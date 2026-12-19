import type { CustomTTSService } from '@/types/customTTS';
import { isBuildingHub } from '@/services/buildingHub';
import type { TTSVoice, TTSVoicesGroup } from '../types';
import { KokoroSpeechProvider, isKokoroVoiceId } from './kokoro';
import { OpenAICompatibleSpeechProvider, CUSTOM_TTS_PROVIDER_ID } from './openaiCompatible';
import { PersonalSpeechProvider, isPersonalVoiceId } from './personal';
import type {
  PrefetchOptions,
  SpeechProvider,
  SpeechSynthesisRequest,
  SpeechSynthesisResult,
  TTSLane,
} from './types';

// Retain the existing custom-engine picker/playback route, with separate local
// adapters for personal and Kokoro ids. A local failure never becomes a remote request.
export class UserSpeechProvider implements SpeechProvider {
  readonly id = CUSTOM_TTS_PROVIDER_ID;
  readonly label = 'Custom TTS';
  // Do not put personal or local Kokoro voice audio into the existing synced book cache.
  readonly cacheable = !isBuildingHub();
  private readonly custom: OpenAICompatibleSpeechProvider;
  private readonly personal = new PersonalSpeechProvider();
  private readonly kokoro = new KokoroSpeechProvider();
  constructor(services: () => CustomTTSService[], allowed: () => Promise<boolean>) {
    this.custom = new OpenAICompatibleSpeechProvider(services, allowed);
  }
  async init(): Promise<boolean> {
    return (await this.kokoro.init()) || (await this.personal.init()) || (await this.custom.init());
  }
  async getAllVoices(): Promise<TTSVoice[]> {
    const [kokoro, local, remote] = await Promise.all([
      this.kokoro.getAllVoices(),
      this.personal.getAllVoices(),
      this.custom.init().then((ready) => (ready ? this.custom.getAllVoices() : [])),
    ]);
    return [...kokoro, ...local, ...remote];
  }
  groupVoices(voices: TTSVoice[]): Omit<TTSVoicesGroup, 'disabled'>[] {
    const isLocal = (v: TTSVoice) => isPersonalVoiceId(v.id) || isKokoroVoiceId(v.id);
    return [
      ...this.kokoro.groupVoices(voices.filter((v) => isKokoroVoiceId(v.id))),
      ...this.personal.groupVoices(voices.filter((v) => isPersonalVoiceId(v.id))),
      ...this.custom.groupVoices(voices.filter((v) => !isLocal(v))),
    ].filter((g) => g.voices.length);
  }
  cacheScope(req: SpeechSynthesisRequest): string {
    if (isKokoroVoiceId(req.voice)) return req.voice;
    return isPersonalVoiceId(req.voice) ? req.voice : this.custom.cacheScope(req);
  }
  async shutdown(): Promise<void> {
    await Promise.all([this.kokoro.shutdown(), this.personal.shutdown()]);
  }
  prefetch(
    reqs: SpeechSynthesisRequest[],
    lane: TTSLane,
    signal: AbortSignal,
    options?: PrefetchOptions,
  ): void {
    const kokoroReqs = reqs.filter((req) => isKokoroVoiceId(req.voice));
    if (kokoroReqs.length) this.kokoro.prefetch(kokoroReqs, lane, signal, options);
    const personalReqs = reqs.filter((req) => isPersonalVoiceId(req.voice));
    if (personalReqs.length) this.personal.prefetch(personalReqs, lane, signal, options);
  }
  synthesize(req: SpeechSynthesisRequest, signal: AbortSignal): Promise<SpeechSynthesisResult> {
    if (isKokoroVoiceId(req.voice)) return this.kokoro.synthesize(req, signal);
    return isPersonalVoiceId(req.voice)
      ? this.personal.synthesize(req, signal)
      : this.custom.synthesize(req, signal);
  }
}
