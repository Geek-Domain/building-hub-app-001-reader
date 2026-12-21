import type {
  PrefetchOptions,
  SpeechSynthesisRequest,
  SpeechSynthesisResult,
  TTSLane,
} from './types';

export type SchedulerPriority = 0 | 1 | 2; // 0 = live, 1 = foreground prefetch, 2 = background prefetch

export interface LocalSpeechSchedulerOptions {
  invoke: (req: SpeechSynthesisRequest, signal: AbortSignal) => Promise<SpeechSynthesisResult>;
  validate: (req: SpeechSynthesisRequest) => boolean;
  maxForeground?: number;
  maxBackground?: number;
}

interface ScheduledEntry {
  key: string;
  req: SpeechSynthesisRequest;
  priority: SchedulerPriority;
  state: 'queued' | 'running' | 'done';
  signal: AbortSignal;
  jobAbort: AbortController;
  lifecycle: AbortSignal;
  onDelivered?: PrefetchOptions['onDelivered'];
  promise: Promise<SpeechSynthesisResult>;
  resolve: (result: SpeechSynthesisResult) => void;
  reject: (reason?: unknown) => void;
}

const createAbortError = () => new DOMException('Aborted', 'AbortError');

const copyResult = (result: SpeechSynthesisResult): SpeechSynthesisResult => ({
  audio: result.audio.slice(0),
  boundaries: result.boundaries.map((b) => ({ ...b })),
});

export class LocalSpeechScheduler {
  readonly #invoke: LocalSpeechSchedulerOptions['invoke'];
  readonly #validate: LocalSpeechSchedulerOptions['validate'];
  readonly #maxForeground: number;
  readonly #maxBackground: number;
  readonly #entries = new Map<string, ScheduledEntry>();
  #lifecycle = new AbortController();
  #active: ScheduledEntry | null = null;

  constructor(options: LocalSpeechSchedulerOptions) {
    this.#invoke = options.invoke;
    this.#validate = options.validate;
    this.#maxForeground = options.maxForeground ?? 3;
    this.#maxBackground = options.maxBackground ?? 2;
  }

  get lifecycleSignal(): AbortSignal {
    return this.#lifecycle.signal;
  }

  init(): void {
    if (this.#lifecycle.signal.aborted) {
      this.#lifecycle = new AbortController();
    }
  }

  shutdown(): void {
    const lifecycle = this.#lifecycle;
    lifecycle.abort();
    const active = this.#active;
    this.#active = null;
    if (active) {
      active.jobAbort.abort();
    }
    const entries = [...this.#entries.values()];
    this.#entries.clear();
    for (const entry of entries) {
      if (entry.state === 'queued' || entry.state === 'running') {
        entry.reject(createAbortError());
      }
    }
  }

  prefetch(
    reqs: SpeechSynthesisRequest[],
    lane: TTSLane,
    signal: AbortSignal,
    options?: PrefetchOptions,
  ): void {
    const lifecycle = this.#lifecycle.signal;
    if (lane !== 'listen' || signal.aborted || lifecycle.aborted) return;
    this.#pruneAborted();

    const priority: SchedulerPriority = options?.background ? 2 : 1;
    const cap = priority === 2 ? this.#maxBackground : this.#maxForeground;

    for (const req of reqs) {
      if (signal.aborted || lifecycle.aborted) break;
      if (!req.text.trim() || !this.#validate(req)) continue;

      const key = this.#cacheKey(req);
      const existing = this.#entries.get(key);
      if (existing) {
        if (existing.priority > priority) {
          existing.priority = priority;
          existing.signal = signal;
        }
        if (options?.onDelivered && !existing.onDelivered) {
          existing.onDelivered = options.onDelivered;
        }
        continue;
      }

      if (this.#countByPriority(priority) >= cap) break;

      const entry = this.#createEntry(key, req, priority, signal, lifecycle, options?.onDelivered);
      this.#entries.set(key, entry);
      this.#pump();
    }
  }

  async synthesize(
    req: SpeechSynthesisRequest,
    signal: AbortSignal,
    options?: PrefetchOptions,
  ): Promise<SpeechSynthesisResult> {
    const lifecycle = this.#lifecycle.signal;
    if (signal.aborted || lifecycle.aborted) throw createAbortError();
    this.#pruneAborted();

    const key = this.#cacheKey(req);
    const existing = this.#entries.get(key);
    const isPrefetchFill = options?.background !== undefined || options?.onDelivered !== undefined;

    if (isPrefetchFill) {
      if (!existing) throw createAbortError();
      const result = await this.#awaitWithAbort(existing.promise, signal, lifecycle);
      if (signal.aborted || lifecycle.aborted) throw createAbortError();
      if (this.#entries.get(key) === existing) this.#entries.delete(key);
      return copyResult(result);
    }

    if (existing) {
      if (existing.state === 'queued') {
        existing.priority = 0;
        existing.signal = signal;
        if (this.#active && this.#active.priority === 2 && this.#active.key !== key) {
          this.#active.jobAbort.abort();
        }
        this.#pump();
      } else if (existing.state === 'running' && existing.priority > 0) {
        existing.priority = 0;
      }

      try {
        const result = await this.#awaitWithAbort(existing.promise, signal, lifecycle);
        if (signal.aborted || lifecycle.aborted) throw createAbortError();
        if (this.#entries.get(key) === existing) this.#entries.delete(key);
        return copyResult(result);
      } catch (err) {
        if (this.#entries.get(key) === existing) this.#entries.delete(key);
        if (signal.aborted || lifecycle.aborted) throw createAbortError();
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          throw err;
        }
      }
    }

    if (this.#active && this.#active.priority === 2) {
      this.#active.jobAbort.abort();
    }

    const liveEntry = this.#createEntry(key, req, 0, signal, lifecycle);
    this.#entries.set(key, liveEntry);
    this.#pump();

    try {
      const result = await this.#awaitWithAbort(liveEntry.promise, signal, lifecycle);
      if (signal.aborted || lifecycle.aborted) throw createAbortError();
      if (this.#entries.get(key) === liveEntry) this.#entries.delete(key);
      return copyResult(result);
    } catch (err) {
      if (this.#entries.get(key) === liveEntry) this.#entries.delete(key);
      if (signal.aborted || lifecycle.aborted) throw createAbortError();
      throw err;
    }
  }

  fulfill(req: Pick<SpeechSynthesisRequest, 'voice' | 'lang' | 'text'>): void {
    const key = this.#cacheKey(req);
    const existing = this.#entries.get(key);
    if (!existing || existing.priority === 0) return;
    if (existing.state === 'queued') {
      this.#entries.delete(key);
      existing.reject(createAbortError());
    } else if (existing.state === 'running') {
      existing.jobAbort.abort();
    } else {
      this.#entries.delete(key);
    }
  }

  #cacheKey(req: Pick<SpeechSynthesisRequest, 'voice' | 'lang' | 'text'>): string {
    return `${req.voice}\0${req.lang}\0${req.text}`;
  }

  #createEntry(
    key: string,
    req: SpeechSynthesisRequest,
    priority: SchedulerPriority,
    signal: AbortSignal,
    lifecycle: AbortSignal,
    onDelivered?: PrefetchOptions['onDelivered'],
  ): ScheduledEntry {
    let resolve!: (result: SpeechSynthesisResult) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<SpeechSynthesisResult>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    void promise.catch(() => {});
    return {
      key,
      req,
      priority,
      state: 'queued',
      signal,
      jobAbort: new AbortController(),
      lifecycle,
      onDelivered,
      promise,
      resolve,
      reject,
    };
  }

  #pruneAborted(): void {
    for (const [key, entry] of this.#entries) {
      if (entry.state === 'running') continue;
      if (entry.signal.aborted || entry.jobAbort.signal.aborted || entry.lifecycle.aborted) {
        this.#entries.delete(key);
        if (entry.state === 'queued') {
          entry.reject(createAbortError());
        }
      }
    }
  }

  #countByPriority(priority: SchedulerPriority): number {
    let count = 0;
    for (const entry of this.#entries.values()) {
      if (entry.priority === priority) count++;
    }
    return count;
  }

  #nextQueuedEntry(): ScheduledEntry | null {
    for (const targetPriority of [0, 1, 2] as const) {
      for (const entry of this.#entries.values()) {
        if (entry.state === 'queued' && entry.priority === targetPriority) {
          return entry;
        }
      }
    }
    return null;
  }

  #pump(): void {
    if (this.#active !== null || this.#lifecycle.signal.aborted) return;
    this.#pruneAborted();

    const next = this.#nextQueuedEntry();
    if (!next) return;

    next.state = 'running';
    this.#active = next;
    void this.#runEntry(next);
  }

  async #runEntry(entry: ScheduledEntry): Promise<void> {
    const combined = new AbortController();
    const abortCombined = () => combined.abort();
    const callerSignal = entry.signal;
    const jobSignal = entry.jobAbort.signal;
    const lifecycleSignal = entry.lifecycle;

    if (callerSignal.aborted || jobSignal.aborted || lifecycleSignal.aborted) {
      combined.abort();
    } else {
      callerSignal.addEventListener('abort', abortCombined, { once: true });
      jobSignal.addEventListener('abort', abortCombined, { once: true });
      lifecycleSignal.addEventListener('abort', abortCombined, { once: true });
    }

    try {
      const result = await this.#invoke(entry.req, combined.signal);
      if (
        combined.signal.aborted ||
        callerSignal.aborted ||
        jobSignal.aborted ||
        lifecycleSignal.aborted
      ) {
        if (this.#entries.get(entry.key) === entry) this.#entries.delete(entry.key);
        entry.reject(createAbortError());
        return;
      }
      entry.state = 'done';
      entry.onDelivered?.(entry.req, copyResult(result));
      entry.resolve(result);
    } catch (error) {
      if (this.#entries.get(entry.key) === entry) this.#entries.delete(entry.key);
      if (
        combined.signal.aborted ||
        callerSignal.aborted ||
        jobSignal.aborted ||
        lifecycleSignal.aborted
      ) {
        entry.reject(createAbortError());
      } else {
        entry.reject(error);
      }
    } finally {
      callerSignal.removeEventListener('abort', abortCombined);
      jobSignal.removeEventListener('abort', abortCombined);
      lifecycleSignal.removeEventListener('abort', abortCombined);
      if (this.#active === entry) {
        this.#active = null;
      }
      this.#pump();
    }
  }

  #awaitWithAbort(
    promise: Promise<SpeechSynthesisResult>,
    signal: AbortSignal,
    lifecycle: AbortSignal,
  ): Promise<SpeechSynthesisResult> {
    if (signal.aborted || lifecycle.aborted) return Promise.reject(createAbortError());
    return new Promise<SpeechSynthesisResult>((resolve, reject) => {
      const onAbort = () => {
        cleanup();
        reject(createAbortError());
      };
      const cleanup = () => {
        signal.removeEventListener('abort', onAbort);
        lifecycle.removeEventListener('abort', onAbort);
      };
      signal.addEventListener('abort', onAbort, { once: true });
      lifecycle.addEventListener('abort', onAbort, { once: true });
      promise.then(
        (res) => {
          cleanup();
          resolve(res);
        },
        (err) => {
          cleanup();
          reject(err);
        },
      );
    });
  }
}
