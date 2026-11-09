// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { WebSpeechClient } from '@/services/tts/WebSpeechClient';
vi.mock('@/services/tts/TTSUtils', () => ({
  TTSUtils: { getPreferredVoice: () => null, sortVoicesPreferLocaleFunc: () => () => 0 },
}));
afterEach(() => vi.unstubAllEnvs());
it('exposes local browser voices and refuses a missing-language default instead of online fallback', async () => {
  vi.stubEnv('NEXT_PUBLIC_BUILDING_HUB', 'true');
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: {
      getVoices: () => [
        { voiceURI: 'online', name: 'Remote', lang: 'en-US', localService: false },
        { voiceURI: 'local', name: 'Device', lang: 'en-GB', localService: true },
      ],
      onvoiceschanged: null,
    },
  });
  const client = new WebSpeechClient();
  await client.init();
  expect((await client.getAllVoices()).map((v) => v.id)).toEqual(['local']);
  expect((await client.getWebSpeechVoiceFromLang('en'))?.id).toBe('local');
  await expect(client.getWebSpeechVoiceFromLang('fr')).rejects.toThrow('NO_LOCAL_VOICE_AVAILABLE');
});
