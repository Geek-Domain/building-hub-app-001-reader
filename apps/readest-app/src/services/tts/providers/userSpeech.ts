import type { CustomTTSService } from '@/types/customTTS';
import { isBuildingHub } from '@/services/buildingHub';
import type { TTSVoice, TTSVoicesGroup } from '../types';
import { KokoroSpeechProvider, isKokoroVoiceId } from './kokoro';
import { OpenAICompatibleSpeechProvider, CUSTOM_TTS_PROVIDER_ID } from './openaiCompatible';
import { PersonalSpeechProvider, isPersonalVoiceId } from './personal';
import { SupertonicSpeechProvider, isSupertonicVoiceId } from './supertonic';
import type {
  PrefetchOptions,
  SpeechProvider,
  SpeechSynthesisRequest,
  SpeechSynthesisResult,
  TTSLane,
} from './types';

// Retain the existing custom-engine picker/playback route, with separate local
// adapters for Supertonic, Kokoro, and personal voice ids. A local failure
// never becomes a remote request.
export class UserSpeechProvider implements SpeechProvider {
  readonly id = CUSTOM_TTS_PROVIDER_ID;
  readonly label = 'Custom TTS';
  // Cached purely on-device (BookTTSCacheStore skips cloud pack sync in Building Hub).
  readonly cacheable = true;
  readonly serialDownload = isBuildingHub();
  private readonly custom: OpenAICompatibleSpeechProvider;
  private readonly supertonic = new SupertonicSpeechProvider();
  private readonly personal = new PersonalSpeechProvider();
  private readonly kokoro = new KokoroSpeechProvider();

  constructor(services: () => CustomTTSService[], allowed: () => Promise<boolean>) {
    this.custom = new OpenAICompatibleSpeechProvider(services, allowed);
  }

  async init(): Promise<boolean> {
    return (
      (await this.supertonic.init()) ||
      (await this.kokoro.init()) ||
      (await this.personal.init()) ||
      (await this.custom.init())
    );
  }

  async getAllVoices(): Promise<TTSVoice[]> {
    const [supertonic, kokoro, local, remote] = await Promise.all([
      this.supertonic.getAllVoices(),
      this.kokoro.getAllVoices(),
      this.personal.getAllVoices(),
      this.custom.init().then((ready) => (ready ? this.custom.getAllVoices() : [])),
    ]);
    return [...supertonic, ...kokoro, ...local, ...remote];
  }

  groupVoices(voices: TTSVoice[]): Omit<TTSVoicesGroup, 'disabled'>[] {
    const isLocal = (v: TTSVoice) =>
      isSupertonicVoiceId(v.id) || isPersonalVoiceId(v.id) || isKokoroVoiceId(v.id);
    return [
      ...this.supertonic.groupVoices(voices.filter((v) => isSupertonicVoiceId(v.id))),
      ...this.kokoro.groupVoices(voices.filter((v) => isKokoroVoiceId(v.id))),
      ...this.personal.groupVoices(voices.filter((v) => isPersonalVoiceId(v.id))),
      ...this.custom.groupVoices(voices.filter((v) => !isLocal(v))),
    ].filter((g) => g.voices.length);
  }

  cacheScope(req: SpeechSynthesisRequest): string {
    if (isSupertonicVoiceId(req.voice)) return req.voice;
    if (isKokoroVoiceId(req.voice)) return req.voice;
    return isPersonalVoiceId(req.voice) ? req.voice : this.custom.cacheScope(req);
  }

  async shutdown(): Promise<void> {
    await Promise.all([
      this.supertonic.shutdown(),
      this.kokoro.shutdown(),
      this.personal.shutdown(),
    ]);
  }

  prefetch(
    reqs: SpeechSynthesisRequest[],
    lane: TTSLane,
    signal: AbortSignal,
    options?: PrefetchOptions,
  ): void {
    const supertonicReqs = reqs.filter((req) => isSupertonicVoiceId(req.voice));
    if (supertonicReqs.length) this.supertonic.prefetch(supertonicReqs, lane, signal, options);
    const kokoroReqs = reqs.filter((req) => isKokoroVoiceId(req.voice));
    if (kokoroReqs.length) this.kokoro.prefetch(kokoroReqs, lane, signal, options);
    const personalReqs = reqs.filter((req) => isPersonalVoiceId(req.voice));
    if (personalReqs.length) this.personal.prefetch(personalReqs, lane, signal, options);
  }

  fulfill(req: SpeechSynthesisRequest): void {
    if (isSupertonicVoiceId(req.voice)) this.supertonic.fulfill(req);
    else if (isKokoroVoiceId(req.voice)) this.kokoro.fulfill(req);
    else if (isPersonalVoiceId(req.voice)) this.personal.fulfill(req);
  }

  synthesize(
    req: SpeechSynthesisRequest,
    signal: AbortSignal,
    options?: PrefetchOptions,
  ): Promise<SpeechSynthesisResult> {
    if (isSupertonicVoiceId(req.voice)) return this.supertonic.synthesize(req, signal, options);
    if (isKokoroVoiceId(req.voice)) return this.kokoro.synthesize(req, signal, options);
    return isPersonalVoiceId(req.voice)
      ? this.personal.synthesize(req, signal, options)
      : this.custom.synthesize(req, signal);
  }
}
