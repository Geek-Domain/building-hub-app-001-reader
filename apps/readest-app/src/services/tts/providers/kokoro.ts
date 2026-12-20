import { invoke } from '@tauri-apps/api/core';
import { isBuildingHub } from '@/services/buildingHub';
import { isTauriAppPlatform } from '@/services/environment';
import type { TTSVoice, TTSVoicesGroup } from '../types';
import { createVoiceRequestId } from './requestId';
import {
  SpeechSynthesisFatalError,
  type PrefetchOptions,
  type SpeechProvider,
  type SpeechSynthesisRequest,
  type SpeechSynthesisResult,
  type TTSLane,
} from './types';

const MAX_PREFETCH_ENTRIES = 6;
const PREFETCH_BATCH_LIMIT = 4;

export const KOKORO_MODEL_BYTES = 132353410;
export const KOKORO_MODEL_ID = 'kokoro-int8-multi-lang-v1_0';

export interface KokoroVoiceStatus {
  supported: boolean;
  installed: boolean;
  modelBytes: number;
  modelId: string;
}

export interface VoiceInstallProgress {
  active: boolean;
  target: string;
  phase: string;
  bytes: number;
  totalBytes: number;
}

export const KOKORO_VOICES: ReadonlyArray<TTSVoice> = [
  { id: 'kokoro:3', name: 'Heart', lang: 'en-US', gender: 'female', literalName: true },
  { id: 'kokoro:2', name: 'Bella', lang: 'en-US', gender: 'female', literalName: true },
  { id: 'kokoro:6', name: 'Nicole', lang: 'en-US', gender: 'female', literalName: true },
  { id: 'kokoro:9', name: 'Sarah', lang: 'en-US', gender: 'female', literalName: true },
  { id: 'kokoro:10', name: 'Sky', lang: 'en-US', gender: 'female', literalName: true },
  { id: 'kokoro:0', name: 'Alloy', lang: 'en-US', gender: 'female', literalName: true },
  { id: 'kokoro:1', name: 'Aoede', lang: 'en-US', gender: 'female', literalName: true },
  { id: 'kokoro:4', name: 'Jessica', lang: 'en-US', gender: 'female', literalName: true },
  { id: 'kokoro:5', name: 'Kore', lang: 'en-US', gender: 'female', literalName: true },
  { id: 'kokoro:7', name: 'Nova', lang: 'en-US', gender: 'female', literalName: true },
  { id: 'kokoro:8', name: 'River', lang: 'en-US', gender: 'female', literalName: true },
  { id: 'kokoro:11', name: 'Adam', lang: 'en-US', gender: 'male', literalName: true },
  { id: 'kokoro:16', name: 'Michael', lang: 'en-US', gender: 'male', literalName: true },
  { id: 'kokoro:12', name: 'Echo', lang: 'en-US', gender: 'male', literalName: true },
  { id: 'kokoro:13', name: 'Eric', lang: 'en-US', gender: 'male', literalName: true },
  { id: 'kokoro:14', name: 'Fenrir', lang: 'en-US', gender: 'male', literalName: true },
  { id: 'kokoro:15', name: 'Liam', lang: 'en-US', gender: 'male', literalName: true },
  { id: 'kokoro:17', name: 'Onyx', lang: 'en-US', gender: 'male', literalName: true },
  { id: 'kokoro:18', name: 'Puck', lang: 'en-US', gender: 'male', literalName: true },
  { id: 'kokoro:21', name: 'Emma', lang: 'en-GB', gender: 'female', literalName: true },
  { id: 'kokoro:22', name: 'Isabella', lang: 'en-GB', gender: 'female', literalName: true },
  { id: 'kokoro:20', name: 'Alice', lang: 'en-GB', gender: 'female', literalName: true },
  { id: 'kokoro:23', name: 'Lily', lang: 'en-GB', gender: 'female', literalName: true },
  { id: 'kokoro:26', name: 'George', lang: 'en-GB', gender: 'male', literalName: true },
  { id: 'kokoro:27', name: 'Lewis', lang: 'en-GB', gender: 'male', literalName: true },
  { id: 'kokoro:24', name: 'Daniel', lang: 'en-GB', gender: 'male', literalName: true },
  { id: 'kokoro:25', name: 'Fable', lang: 'en-GB', gender: 'male', literalName: true },
];

export const isKokoroVoiceId = (id: string): boolean => /^kokoro:(?:[0-9]|1[0-9]|2[0-7])$/.test(id);

type KokoroCommand =
  | { action: 'kokoro_status' | 'kokoro_release' | 'install_progress' }
  | { action: 'kokoro_install'; requestId?: string }
  | { action: 'kokoro_synthesize'; id: string; text: string; requestId: string }
  | { action: 'cancel'; requestId: string };

const kokoroCommand = <T>(payload: KokoroCommand): Promise<T> =>
  invoke('plugin:native-tts|personal_voice', { payload });

const unavailable: KokoroVoiceStatus = {
  supported: false,
  installed: false,
  modelBytes: KOKORO_MODEL_BYTES,
  modelId: KOKORO_MODEL_ID,
};

export async function getKokoroVoiceStatus(): Promise<KokoroVoiceStatus> {
  if (!isBuildingHub() || !isTauriAppPlatform()) return { ...unavailable };
  try {
    return await kokoroCommand<KokoroVoiceStatus>({ action: 'kokoro_status' });
  } catch {
    return { ...unavailable };
  }
}

export async function installKokoroModel(requestId?: string): Promise<void> {
  await kokoroCommand<void>({ action: 'kokoro_install', requestId });
}

export async function getVoiceInstallProgress(): Promise<VoiceInstallProgress | null> {
  if (!isBuildingHub() || !isTauriAppPlatform()) return null;
  try {
    return await kokoroCommand<VoiceInstallProgress>({ action: 'install_progress' });
  } catch {
    return null;
  }
}

export class KokoroSpeechProvider implements SpeechProvider {
  readonly id = 'kokoro-tts';
  readonly label = 'Kokoro Expressive (offline)';
  readonly cacheable = false;
  readonly #cache = new Map<string, Promise<SpeechSynthesisResult>>();
  #prefetchTail: Promise<void> = Promise.resolve();

  #cacheKey(req: Pick<SpeechSynthesisRequest, 'voice' | 'lang' | 'text'>): string {
    return `${req.voice}\0${req.lang}\0${req.text}`;
  }

  #copyResult(result: SpeechSynthesisResult): SpeechSynthesisResult {
    return {
      audio: result.audio.slice(0),
      boundaries: result.boundaries.map((b) => ({ ...b })),
    };
  }

  #rememberPrefetch(key: string, promise: Promise<SpeechSynthesisResult>): void {
    if (this.#cache.has(key)) this.#cache.delete(key);
    while (this.#cache.size >= MAX_PREFETCH_ENTRIES) {
      const oldest = this.#cache.keys().next().value;
      if (oldest === undefined) break;
      this.#cache.delete(oldest);
    }
    this.#cache.set(key, promise);
  }

  async init(): Promise<boolean> {
    const status = await getKokoroVoiceStatus();
    return status.supported && status.installed;
  }

  async getAllVoices(): Promise<TTSVoice[]> {
    const status = await getKokoroVoiceStatus();
    return status.supported && status.installed ? KOKORO_VOICES.map((voice) => ({ ...voice })) : [];
  }

  groupVoices(voices: TTSVoice[]): Omit<TTSVoicesGroup, 'disabled'>[] {
    return [{ id: this.id, name: this.label, voices }];
  }

  async shutdown(): Promise<void> {
    this.#cache.clear();
    if (isBuildingHub() && isTauriAppPlatform()) {
      await kokoroCommand({ action: 'kokoro_release' }).catch(() => {});
    }
  }

  async #invokeSynthesize(
    req: SpeechSynthesisRequest,
    signal: AbortSignal,
  ): Promise<SpeechSynthesisResult> {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    if (req.lang.toLowerCase().split('-')[0] !== 'en') {
      throw new SpeechSynthesisFatalError('KOKORO_ENGLISH_ONLY');
    }
    const match = /^kokoro:(?:[0-9]|1[0-9]|2[0-7])$/.exec(req.voice);
    if (!match) throw new SpeechSynthesisFatalError('INVALID_KOKORO_VOICE');
    const sid = req.voice.slice('kokoro:'.length);
    const requestId = createVoiceRequestId();
    const abort = () => {
      void kokoroCommand({ action: 'cancel', requestId }).catch(() => {});
    };
    signal.addEventListener('abort', abort, { once: true });
    try {
      const result = await kokoroCommand<{ audio: string }>({
        action: 'kokoro_synthesize',
        id: sid,
        text: req.text,
        requestId,
      });
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const audio = Uint8Array.from(atob(result.audio), (c) => c.charCodeAt(0));
      if (audio.length < 44 || String.fromCharCode(...audio.subarray(0, 4)) !== 'RIFF') {
        throw new Error('INVALID_GENERATED_AUDIO');
      }
      return { audio: audio.buffer, boundaries: [] };
    } catch (error) {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      throw new SpeechSynthesisFatalError(error instanceof Error ? error.message : String(error));
    } finally {
      signal.removeEventListener('abort', abort);
    }
  }

  prefetch(
    reqs: SpeechSynthesisRequest[],
    lane: TTSLane,
    signal: AbortSignal,
    options?: PrefetchOptions,
  ): void {
    if (lane !== 'listen' || signal.aborted) return;
    let queued = 0;
    for (const req of reqs) {
      if (queued >= PREFETCH_BATCH_LIMIT || signal.aborted) break;
      if (!req.text.trim() || !isKokoroVoiceId(req.voice)) continue;
      if (req.lang.toLowerCase().split('-')[0] !== 'en') continue;
      const key = this.#cacheKey(req);
      if (this.#cache.has(key)) continue;
      queued++;
      const promise = this.#prefetchTail
        .catch(() => {})
        .then(async () => {
          if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
          const res = await this.#invokeSynthesize(req, signal);
          options?.onDelivered?.(req, this.#copyResult(res));
          return res;
        })
        .catch((err) => {
          if (this.#cache.get(key) === promise) this.#cache.delete(key);
          throw err;
        });
      this.#prefetchTail = promise.then(
        () => undefined,
        () => undefined,
      );
      this.#rememberPrefetch(key, promise);
      void promise.catch(() => {});
    }
  }

  async synthesize(
    req: SpeechSynthesisRequest,
    signal: AbortSignal,
  ): Promise<SpeechSynthesisResult> {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const key = this.#cacheKey(req);
    const cached = this.#cache.get(key);
    if (cached) {
      try {
        const result = await cached;
        if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
        this.#cache.delete(key);
        return this.#copyResult(result);
      } catch {
        this.#cache.delete(key);
        if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      }
    }
    return this.#invokeSynthesize(req, signal);
  }
}
