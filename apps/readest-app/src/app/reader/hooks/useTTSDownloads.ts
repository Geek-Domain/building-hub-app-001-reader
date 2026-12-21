import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isBuildingHub } from '@/services/buildingHub';
import { useBookDataStore } from '@/store/bookDataStore';
import { useTranslation } from '@/hooks/useTranslation';
import {
  chapterDownloadStatus,
  deriveDownloadChapters,
  DownloadChapter,
  SectionCacheStatus,
} from '@/services/tts/downloadChapters';
import type { TTSController } from '@/services/tts/TTSController';
import { getBookHashFromKey } from '@/services/tts/TTSSessionManager';
import { ttsDownloadManager } from '@/services/tts/ttsDownloadManager';
import type { TTSDownloadItem } from '@/store/ttsDownloadStore';
import { useTTSDownloadStore } from '@/store/ttsDownloadStore';

export interface UseTTSDownloadsResult {
  supported: boolean;
  chapters: DownloadChapter[];
  statuses: Map<number, SectionCacheStatus>;
  cacheBytes: number;
  clearing: boolean;
  // This book's queue rows (pending/in_progress/failed); completed chapters
  // leave the queue and surface through the cache-status badges instead.
  items: TTSDownloadItem[];
  itemFor: (chapter: DownloadChapter) => TTSDownloadItem | undefined;
  downloadChapter: (chapter: DownloadChapter) => void;
  downloadAll: () => void;
  cancelChapter: (chapter: DownloadChapter) => void;
  cancelAll: () => void;
  clearDownloads: () => Promise<void>;
  statusOf: (chapter: DownloadChapter) => 'none' | 'partial' | 'complete';
  refresh: () => Promise<void>;
}

const orderChaptersForQueue = (
  chapters: DownloadChapter[],
  activeSectionIndex: number | null,
): DownloadChapter[] => {
  if (activeSectionIndex == null || activeSectionIndex < 0) return chapters;
  const activeIdx = chapters.findIndex(
    (chapter) =>
      activeSectionIndex >= chapter.startSection && activeSectionIndex < chapter.endSection,
  );
  if (activeIdx <= 0) return chapters;
  return [...chapters.slice(activeIdx), ...chapters.slice(0, activeIdx)];
};

// Orchestrates the podcast download surface: derives chapters from the TOC,
// reads per-section cache status, and drives the persistent per-book queue
// (ttsDownloadStore + ttsDownloadManager). Everything is off the playback
// path; a download can run while the user listens.
export const useTTSDownloads = (
  bookKey: string,
  getController: () => TTSController | null,
  isOpen: boolean,
  // The session's clients are initialized, so its engine and voice are
  // chosen: a download started earlier would use the default engine.
  clientsReady: boolean,
  activeSectionIndex: number | null = null,
): UseTTSDownloadsResult => {
  const _ = useTranslation();
  const getBookData = useBookDataStore((s) => s.getBookData);
  const [chapters, setChapters] = useState<DownloadChapter[]>([]);
  const [statuses, setStatuses] = useState<Map<number, SectionCacheStatus>>(new Map());
  const [cacheBytes, setCacheBytes] = useState(0);
  const [clearing, setClearing] = useState(false);
  const clearingRef = useRef(false);
  const userCancelledRef = useRef(false);
  const autoQueuedBookRef = useRef<string | null>(null);
  const refreshGeneration = useRef(0);
  const bookHash = getBookHashFromKey(bookKey);

  useEffect(() => {
    userCancelledRef.current = false;
    autoQueuedBookRef.current = null;
  }, [bookHash]);

  const controller = getController();
  const supported = !!controller?.canDownload();

  const allItems = useTTSDownloadStore((state) => state.items);
  const items = useMemo(
    () => Object.values(allItems).filter((item) => item.bookHash === bookHash),
    [allItems, bookHash],
  );

  // Bind the book to the manager while a download-capable session is live so
  // queued items — including rows restored from a previous session — process.
  useEffect(() => {
    if (!supported || !clientsReady) return;
    ttsDownloadManager.attachController(bookHash, getController);
    return () => ttsDownloadManager.detachController(bookHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported, clientsReady, bookHash]);

  useEffect(() => {
    let cancelled = false;
    setChapters([]);
    if (!controller) return;
    const toc = getBookData(bookKey)?.bookDoc?.toc ?? [];
    const view = controller.view;
    const sectionCount = view?.book?.sections?.length ?? 0;
    if (!sectionCount) return;
    // PDF destinations resolve asynchronously; never start this work during render.
    void deriveDownloadChapters(
      toc,
      async (href) => {
        try {
          return (await view.resolveNavigation(href))?.index ?? null;
        } catch {
          return null;
        }
      },
      sectionCount,
      (n) => _('Section {{index}}', { index: n }),
    ).then((nextChapters) => {
      if (!cancelled) setChapters(nextChapters);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookKey, controller, isOpen]);

  const refresh = useCallback(async () => {
    const generation = ++refreshGeneration.current;
    const ctrl = getController();
    if (!ctrl) return;
    const [nextStatuses, bytes] = await Promise.all([
      ctrl.getSectionCacheStatuses(),
      ctrl.getCacheBytes(),
    ]);
    if (generation !== refreshGeneration.current) return;
    setStatuses(nextStatuses);
    setCacheBytes(bytes);
  }, [getController]);

  // Refresh on open so badges reflect what playback has already cached.
  useEffect(() => {
    if (isOpen) void refresh();
  }, [isOpen, refresh]);

  // Refresh when the queue set changes (a chapter completed or failed);
  // progress-only updates must not re-read the database.
  const itemSnapshot = items.map((item) => `${item.id}:${item.status}`).join('|');
  useEffect(() => {
    if (isOpen) void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, itemSnapshot]);

  // In Building Hub, automatically pre-render missing chapters starting from
  // the current chapter forward once the book and voice clients are ready.
  useEffect(() => {
    if (!isBuildingHub() || !supported || !clientsReady || !chapters.length) return;
    if (clearingRef.current || userCancelledRef.current) return;
    if (autoQueuedBookRef.current === bookHash) return;
    const ctrl = getController();
    if (!ctrl) return;
    let cancelled = false;
    void ctrl.getSectionCacheStatuses().then((nextStatuses) => {
      if (cancelled || clearingRef.current || userCancelledRef.current) return;
      if (autoQueuedBookRef.current === bookHash) return;
      autoQueuedBookRef.current = bookHash;
      setStatuses(nextStatuses);
      const pending = orderChaptersForQueue(chapters, activeSectionIndex).filter(
        (chapter) =>
          chapterDownloadStatus(chapter, nextStatuses) !== 'complete' &&
          !useTTSDownloadStore.getState().itemForChapter(bookHash, chapter.key),
      );
      if (pending.length) ttsDownloadManager.queueAll(bookHash, pending);
    });
    return () => {
      cancelled = true;
    };
  }, [bookHash, supported, clientsReady, chapters, activeSectionIndex, getController]);

  const itemFor = useCallback(
    (chapter: DownloadChapter) =>
      useTTSDownloadStore.getState().itemForChapter(bookHash, chapter.key),
    [bookHash],
  );

  const downloadChapter = useCallback(
    (chapter: DownloadChapter) => {
      if (supported && !clearingRef.current) ttsDownloadManager.queueChapter(bookHash, chapter);
    },
    [bookHash, supported],
  );

  const downloadAll = useCallback(() => {
    if (!supported || clearingRef.current) return;
    userCancelledRef.current = false;
    const pending = orderChaptersForQueue(chapters, activeSectionIndex).filter(
      (c) => chapterDownloadStatus(c, statuses) !== 'complete',
    );
    ttsDownloadManager.queueAll(bookHash, pending);
  }, [activeSectionIndex, bookHash, chapters, statuses, supported]);

  const cancelChapter = useCallback(
    (chapter: DownloadChapter) => {
      const item = useTTSDownloadStore.getState().itemForChapter(bookHash, chapter.key);
      if (item) ttsDownloadManager.cancelItem(item.id);
    },
    [bookHash],
  );

  const cancelAll = useCallback(() => {
    userCancelledRef.current = true;
    void ttsDownloadManager.removeBook(bookHash);
  }, [bookHash]);

  const clearDownloads = useCallback(async () => {
    if (clearingRef.current) return;
    clearingRef.current = true;
    userCancelledRef.current = true;
    setClearing(true);
    const ctrl = getController();
    try {
      await ttsDownloadManager.removeBook(bookHash);
      if (!ctrl) return;
      await ctrl.clearDownloads();
      await refresh();
    } finally {
      clearingRef.current = false;
      setClearing(false);
    }
  }, [bookHash, getController, refresh]);

  const statusOf = useCallback(
    (chapter: DownloadChapter) => chapterDownloadStatus(chapter, statuses),
    [statuses],
  );

  return {
    supported,
    chapters,
    statuses,
    cacheBytes,
    clearing,
    items,
    itemFor,
    downloadChapter,
    downloadAll,
    cancelChapter,
    cancelAll,
    clearDownloads,
    statusOf,
    refresh,
  };
};
