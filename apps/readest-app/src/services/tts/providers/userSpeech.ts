import type { CustomTTSService } from '@/types/customTTS';
import { isBuildingHub } from '@/services/buildingHub';
import type { TTSVoice, TTSVoicesGroup } from '../types';
import { OpenAICompatibleSpeechProvider, CUSTOM_TTS_PROVIDER_ID } from './openaiCompatible';
import { PersonalSpeechProvider, isPersonalVoiceId } from './personal';
import type {
  PrefetchOptions,
  SpeechProvider,
  SpeechSynthesisRequest,
  SpeechSynthesisResult,
  TTSLane,
} from './types';

// Retain the existing custom-engine picker/playback route, with a separate local
// adapter for personal ids. A local failure never becomes a remote request.
export class UserSpeechProvider implements SpeechProvider {
  readonly id = CUSTOM_TTS_PROVIDER_ID;
  readonly label = 'Custom TTS';
  // Do not put personal voice audio into the existing synced book cache.
  readonly cacheable = !isBuildingHub();
  private readonly custom: OpenAICompatibleSpeechProvider;
  private readonly personal = new PersonalSpeechProvider();
  constructor(services: () => CustomTTSService[], allowed: () => Promise<boolean>) {
    this.custom = new OpenAICompatibleSpeechProvider(services, allowed);
  }
  async init(): Promise<boolean> {
    return (await this.personal.init()) || (await this.custom.init());
  }
  async getAllVoices(): Promise<TTSVoice[]> {
    const [local, remote] = await Promise.all([
      this.personal.getAllVoices(),
      this.custom.init().then((ready) => (ready ? this.custom.getAllVoices() : [])),
    ]);
    return [...local, ...remote];
  }
  groupVoices(voices: TTSVoice[]): Omit<TTSVoicesGroup, 'disabled'>[] {
    return [
      ...this.personal.groupVoices(voices.filter((v) => isPersonalVoiceId(v.id))),
      ...this.custom.groupVoices(voices.filter((v) => !isPersonalVoiceId(v.id))),
    ].filter((g) => g.voices.length);
  }
  cacheScope(req: SpeechSynthesisRequest): string {
    return isPersonalVoiceId(req.voice) ? req.voice : this.custom.cacheScope(req);
  }
  async shutdown(): Promise<void> {
    await this.personal.shutdown();
  }
  prefetch(
    reqs: SpeechSynthesisRequest[],
    lane: TTSLane,
    signal: AbortSignal,
    options?: PrefetchOptions,
  ): void {
    const personalReqs = reqs.filter((req) => isPersonalVoiceId(req.voice));
    if (personalReqs.length) this.personal.prefetch(personalReqs, lane, signal, options);
  }
  synthesize(req: SpeechSynthesisRequest, signal: AbortSignal): Promise<SpeechSynthesisResult> {
    return isPersonalVoiceId(req.voice)
      ? this.personal.synthesize(req, signal)
      : this.custom.synthesize(req, signal);
  }
}
