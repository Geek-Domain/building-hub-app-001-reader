import { invoke } from '@tauri-apps/api/core';
import { isBuildingHub } from '@/services/buildingHub';
import { isTauriAppPlatform } from '@/services/environment';
import type { TTSVoice, TTSVoicesGroup } from '../types';
import { LocalSpeechScheduler } from './localSpeechScheduler';
import { createVoiceRequestId } from './requestId';
import {
  SpeechSynthesisFatalError,
  type PrefetchOptions,
  type SpeechProvider,
  type SpeechSynthesisRequest,
  type SpeechSynthesisResult,
  type TTSLane,
} from './types';

import { decodeNativeWavBase64, synthesizeBoundedWavChunks } from './wavChunks';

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
  readonly prefetchLimits = { maxForeground: 3, maxBackground: 2 };
  readonly #scheduler = new LocalSpeechScheduler({
    invoke: (req, signal) => this.#invokeSynthesize(req, signal),
    validate: (req) => isKokoroVoiceId(req.voice) && req.lang.toLowerCase().split('-')[0] === 'en',
    ...this.prefetchLimits,
  });

  async init(): Promise<boolean> {
    this.#scheduler.init();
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
    this.#scheduler.shutdown();
    if (isBuildingHub() && isTauriAppPlatform()) {
      await kokoroCommand({ action: 'kokoro_release' }).catch(() => {});
    }
  }

  async #invokeSynthesize(
    req: SpeechSynthesisRequest,
    signal: AbortSignal,
  ): Promise<SpeechSynthesisResult> {
    return synthesizeBoundedWavChunks(
      req.text,
      signal,
      this.#scheduler.lifecycleSignal,
      (chunkText) => this.#invokeChunk({ ...req, text: chunkText }, signal),
    );
  }

  async #invokeChunk(
    req: SpeechSynthesisRequest,
    signal: AbortSignal,
  ): Promise<SpeechSynthesisResult> {
    const lifecycle = this.#scheduler.lifecycleSignal;
    if (signal.aborted || lifecycle.aborted) throw new DOMException('Aborted', 'AbortError');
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
    lifecycle.addEventListener('abort', abort, { once: true });
    try {
      const result = await kokoroCommand<{ audio: string }>({
        action: 'kokoro_synthesize',
        id: sid,
        text: req.text,
        requestId,
      });
      if (signal.aborted || lifecycle.aborted) throw new DOMException('Aborted', 'AbortError');
      return decodeNativeWavBase64(result.audio);
    } catch (error) {
      if (signal.aborted || lifecycle.aborted) throw new DOMException('Aborted', 'AbortError');
      throw new SpeechSynthesisFatalError(error instanceof Error ? error.message : String(error));
    } finally {
      signal.removeEventListener('abort', abort);
      lifecycle.removeEventListener('abort', abort);
    }
  }

  prefetch(
    reqs: SpeechSynthesisRequest[],
    lane: TTSLane,
    signal: AbortSignal,
    options?: PrefetchOptions,
  ): void {
    this.#scheduler.prefetch(reqs, lane, signal, options);
  }

  fulfill(req: SpeechSynthesisRequest): void {
    this.#scheduler.fulfill(req);
  }

  synthesize(
    req: SpeechSynthesisRequest,
    signal: AbortSignal,
    options?: PrefetchOptions,
  ): Promise<SpeechSynthesisResult> {
    return this.#scheduler.synthesize(req, signal, options);
  }
}
