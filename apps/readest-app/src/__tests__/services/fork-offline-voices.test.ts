// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
const probe = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ data: new ArrayBuffer(1), boundaries: [] }),
);
vi.mock('@/libs/edgeTTS', () => ({
  EdgeSpeechTTS: class {
    static voices = [{ id: 'online', name: 'Online', lang: 'en' }];
    create = probe;
    createAudioData = probe;
  },
}));
import { EdgeSpeechProvider } from '@/services/tts/providers/edge';
afterEach(() => {
  vi.unstubAllEnvs();
  probe.mockClear();
});
it('does not probe, catalogue or synthesize online Edge voices in the offline fork', async () => {
  vi.stubEnv('NEXT_PUBLIC_BUILDING_HUB', 'true');
  const provider = new EdgeSpeechProvider();
  expect(await provider.init()).toBe(false);
  expect(await provider.getAllVoices()).toEqual([]);
  await expect(
    provider.synthesize(
      { lang: 'en', text: 'Private book.', voice: 'online', pitch: 1 },
      new AbortController().signal,
    ),
  ).rejects.toThrow('ONLINE_VOICE_DISABLED');
  expect(probe).not.toHaveBeenCalled();
});
