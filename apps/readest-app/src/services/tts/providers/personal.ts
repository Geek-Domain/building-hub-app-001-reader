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

export interface PersonalProfile {
  id: string;
  name: string;
  lang: string;
  fingerprint: string;
  ready: boolean;
}
export interface PersonalVoiceStatus {
  supported: boolean;
  installed: boolean;
  modelBytes: number;
  modelId: string;
  profiles: PersonalProfile[];
}
type VoiceCommand =
  | {
      action: 'status' | 'install' | 'release' | 'record_start' | 'record_stop' | 'record_cancel';
      requestId?: string;
    }
  | { action: 'save'; id: string; name: string; reference: string; requestId?: string }
  | { action: 'delete'; id: string; requestId?: string }
  | { action: 'synthesize'; id: string; fingerprint: string; text: string; requestId: string }
  | { action: 'cancel'; requestId: string };

export const personalVoiceCommand = <T>(payload: VoiceCommand): Promise<T> =>
  invoke('plugin:native-tts|personal_voice', { payload });
export const personalVoiceId = (profile: Pick<PersonalProfile, 'id' | 'fingerprint'>) =>
  `personal:${profile.id}:${profile.fingerprint}`;
export const isPersonalVoiceId = (id: string) => id.startsWith('personal:');
const unavailable: PersonalVoiceStatus = {
  supported: false,
  installed: false,
  modelBytes: 98337865,
  modelId: 'pocket-en-int8-20260126',
  profiles: [],
};
export async function getPersonalVoiceStatus(): Promise<PersonalVoiceStatus> {
  if (!isBuildingHub() || !isTauriAppPlatform()) return { ...unavailable, profiles: [] };
  try {
    return await personalVoiceCommand<PersonalVoiceStatus>({ action: 'status' });
  } catch {
    return { ...unavailable, profiles: [] };
  }
}
export async function savePersonalNarrationReference(
  id: string,
  name: string,
  reference: Blob,
): Promise<void> {
  const bytes = new Uint8Array(await reference.arrayBuffer());
  // Bounded prepared WAV only. Never upload or pass the long original to inference.
  if (bytes.length > 720044) throw new Error('INVALID_REFERENCE');
  let binary = '';
  for (let at = 0; at < bytes.length; at += 8192)
    binary += String.fromCharCode(...bytes.subarray(at, at + 8192));
  await personalVoiceCommand({ action: 'save', id, name, reference: btoa(binary) });
}
export class PersonalSpeechProvider implements SpeechProvider {
  readonly id = 'personal-tts';
  readonly label = 'Personal voices (offline)';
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
    const status = await getPersonalVoiceStatus();
    return status.supported && status.installed;
  }
  async getAllVoices(): Promise<TTSVoice[]> {
    const status = await getPersonalVoiceStatus();
    return status.supported && status.installed
      ? status.profiles
          .filter((p) => p.ready)
          .map((p) => ({ id: personalVoiceId(p), name: p.name, lang: p.lang, literalName: true }))
      : [];
  }
  groupVoices(voices: TTSVoice[]): Omit<TTSVoicesGroup, 'disabled'>[] {
    return [{ id: this.id, name: this.label, voices }];
  }
  async shutdown(): Promise<void> {
    this.#cache.clear();
    if (isBuildingHub() && isTauriAppPlatform())
      await personalVoiceCommand({ action: 'release' }).catch(() => {});
  }

  async #invokeSynthesize(
    req: SpeechSynthesisRequest,
    signal: AbortSignal,
  ): Promise<SpeechSynthesisResult> {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    if (req.lang.toLowerCase().split('-')[0] !== 'en')
      throw new SpeechSynthesisFatalError('PERSONAL_VOICE_ENGLISH_ONLY');
    const match = /^personal:([A-Za-z0-9_-]{1,80}):([a-f0-9]{64})$/.exec(req.voice);
    if (!match) throw new SpeechSynthesisFatalError('INVALID_PERSONAL_VOICE');
    const requestId = createVoiceRequestId();
    const abort = () => {
      void personalVoiceCommand({ action: 'cancel', requestId }).catch(() => {});
    };
    signal.addEventListener('abort', abort, { once: true });
    try {
      const result = await personalVoiceCommand<{ audio: string }>({
        action: 'synthesize',
        id: match[1]!,
        fingerprint: match[2]!,
        text: req.text,
        requestId,
      });
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const audio = Uint8Array.from(atob(result.audio), (c) => c.charCodeAt(0));
      if (audio.length < 44 || String.fromCharCode(...audio.subarray(0, 4)) !== 'RIFF')
        throw new Error('INVALID_GENERATED_AUDIO');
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
      if (!req.text.trim() || !isPersonalVoiceId(req.voice)) continue;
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
