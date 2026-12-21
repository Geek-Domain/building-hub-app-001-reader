// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
const probe = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ data: new ArrayBuffer(1), boundaries: [] }),
);
vi.mock('@/libs/edgeTTS', () => ({
  EdgeSpeechTTS: class {
    static voices = [{ id: 'en-US-AriaNeural', name: 'Aria', lang: 'en-US' }];
    create = probe;
    createAudioData = probe;
  },
}));
import { EdgeSpeechProvider } from '@/services/tts/providers/edge';
afterEach(() => {
  vi.unstubAllEnvs();
  probe.mockClear();
});
it('allows free direct Edge Neural TTS over wss in Building Hub', async () => {
  vi.stubEnv('NEXT_PUBLIC_BUILDING_HUB', 'true');
  const provider = new EdgeSpeechProvider();
  expect(await provider.init('wss')).toBe(true);
  expect(await provider.getAllVoices()).toEqual([
    { id: 'en-US-AriaNeural', name: 'Aria', lang: 'en-US' },
  ]);
  const res = await provider.synthesize(
    { lang: 'en', text: 'Online book.', voice: 'en-US-AriaNeural', pitch: 1 },
    new AbortController().signal,
  );
  expect(res.audio.byteLength).toBe(1);
  expect(probe).toHaveBeenCalled();
});
