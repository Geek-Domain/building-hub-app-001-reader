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

export const SUPERTONIC_MODEL_BYTES = 84692981;
export const SUPERTONIC_MODEL_ID = 'sherpa-onnx-supertonic-tts-int8-2026-03-06';

export interface SupertonicVoiceStatus {
  supported: boolean;
  installed: boolean;
  modelBytes: number;
  modelId: string;
}

export const SUPERTONIC_VOICES: ReadonlyArray<TTSVoice> = Array.from({ length: 10 }, (_, i) => ({
  id: `supertonic:${i}`,
  name: `Supertonic ${i + 1}`,
  lang: 'en-US',
  literalName: true,
}));

export const isSupertonicVoiceId = (id: string): boolean => /^supertonic:[0-9]$/.test(id);

type SupertonicCommand =
  | { action: 'supertonic_status' | 'supertonic_release' }
  | { action: 'supertonic_install'; requestId?: string }
  | { action: 'supertonic_synthesize'; id: string; text: string; requestId: string }
  | { action: 'cancel'; requestId: string };

const supertonicCommand = <T>(payload: SupertonicCommand): Promise<T> =>
  invoke('plugin:native-tts|personal_voice', { payload });

const unavailable: SupertonicVoiceStatus = {
  supported: false,
  installed: false,
  modelBytes: SUPERTONIC_MODEL_BYTES,
  modelId: SUPERTONIC_MODEL_ID,
};

export async function getSupertonicVoiceStatus(): Promise<SupertonicVoiceStatus> {
  if (!isBuildingHub() || !isTauriAppPlatform()) return { ...unavailable };
  try {
    return await supertonicCommand<SupertonicVoiceStatus>({ action: 'supertonic_status' });
  } catch {
    return { ...unavailable };
  }
}

export async function installSupertonicModel(requestId?: string): Promise<void> {
  await supertonicCommand<void>({ action: 'supertonic_install', requestId });
}

export class SupertonicSpeechProvider implements SpeechProvider {
  readonly id = 'supertonic-tts';
  readonly label = 'Supertonic Fast (offline)';
  readonly cacheable = true;
  readonly prefetchLimits = { maxForeground: 3, maxBackground: 2 };
  readonly #scheduler = new LocalSpeechScheduler({
    invoke: (req, signal) => this.#invokeSynthesize(req, signal),
    validate: (req) =>
      isSupertonicVoiceId(req.voice) && req.lang.toLowerCase().split('-')[0] === 'en',
    ...this.prefetchLimits,
  });

  async init(): Promise<boolean> {
    this.#scheduler.init();
    const status = await getSupertonicVoiceStatus();
    return status.supported && status.installed;
  }

  async getAllVoices(): Promise<TTSVoice[]> {
    const status = await getSupertonicVoiceStatus();
    return status.supported && status.installed
      ? SUPERTONIC_VOICES.map((voice) => ({ ...voice }))
      : [];
  }

  groupVoices(voices: TTSVoice[]): Omit<TTSVoicesGroup, 'disabled'>[] {
    return [{ id: this.id, name: this.label, voices }];
  }

  async shutdown(): Promise<void> {
    this.#scheduler.shutdown();
    if (isBuildingHub() && isTauriAppPlatform()) {
      await supertonicCommand({ action: 'supertonic_release' }).catch(() => {});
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
      throw new SpeechSynthesisFatalError('SUPERTONIC_ENGLISH_ONLY');
    }
    if (!isSupertonicVoiceId(req.voice)) {
      throw new SpeechSynthesisFatalError('INVALID_SUPERTONIC_VOICE');
    }
    const sid = req.voice.slice('supertonic:'.length);
    const requestId = createVoiceRequestId();
    const abort = () => {
      void supertonicCommand({ action: 'cancel', requestId }).catch(() => {});
    };
    signal.addEventListener('abort', abort, { once: true });
    lifecycle.addEventListener('abort', abort, { once: true });
    try {
      const result = await supertonicCommand<{ audio: string }>({
        action: 'supertonic_synthesize',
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
