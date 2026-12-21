// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
const call = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke: call }));
import { PersonalSpeechProvider, personalVoiceId } from '@/services/tts/providers/personal';
const fingerprint = 'a'.repeat(64);
const status = {
  supported: true,
  installed: true,
  modelBytes: 98336520,
  modelId: 'pocket-en-int8-20260126',
  profiles: [
    { id: 'mine', name: 'My voice', fingerprint, ready: true, lang: 'en' },
    { id: 'unprepared', name: 'Unprepared', fingerprint, ready: false, lang: 'en' },
  ],
};
afterEach(() => {
  vi.unstubAllEnvs();
  call.mockReset();
});
function enable() {
  vi.stubEnv('NEXT_PUBLIC_BUILDING_HUB', 'true');
  vi.stubEnv('NEXT_PUBLIC_APP_PLATFORM', 'tauri');
}
it('offers only prepared native profiles when the local model is installed', async () => {
  enable();
  call.mockResolvedValue(status);
  const provider = new PersonalSpeechProvider();
  expect(await provider.init()).toBe(true);
  expect(await provider.getAllVoices()).toEqual([
    { id: personalVoiceId(status.profiles[0]!), name: 'My voice', lang: 'en', literalName: true },
  ]);
  call.mockResolvedValue({ ...status, installed: false });
  expect(await provider.getAllVoices()).toEqual([]);
});
it('does not invoke a native or hosted service outside the fork/native platform', async () => {
  expect(await new PersonalSpeechProvider().init()).toBe(false);
  expect(call).not.toHaveBeenCalled();
});
it('sends exact text and selected reference identity to native inference and receives WAV bytes', async () => {
  enable();
  const bytes = new Uint8Array(44);
  bytes.set([82, 73, 70, 70]);
  call.mockResolvedValue({ audio: Buffer.from(bytes).toString('base64') });
  const result = await new PersonalSpeechProvider().synthesize(
    {
      lang: 'en',
      text: 'Exact book wording.',
      voice: personalVoiceId(status.profiles[0]!),
      pitch: 1,
    },
    new AbortController().signal,
  );
  expect(new Uint8Array(result.audio)).toEqual(bytes);
  expect(result.boundaries).toEqual([]);
  expect(call).toHaveBeenCalledWith('plugin:native-tts|personal_voice', {
    payload: expect.objectContaining({
      action: 'synthesize',
      id: 'mine',
      fingerprint,
      text: 'Exact book wording.',
    }),
  });
});
it('refuses unsupported languages and cancelled requests without falling back online', async () => {
  enable();
  const provider = new PersonalSpeechProvider();
  const abort = new AbortController();
  abort.abort();
  await expect(
    provider.synthesize(
      { lang: 'en', text: 'Book', voice: personalVoiceId(status.profiles[0]!), pitch: 1 },
      abort.signal,
    ),
  ).rejects.toThrow();
  await expect(
    provider.synthesize(
      { lang: 'fr', text: 'Livre', voice: personalVoiceId(status.profiles[0]!), pitch: 1 },
      new AbortController().signal,
    ),
  ).rejects.toThrow('PERSONAL_VOICE_ENGLISH_ONLY');
  expect(call).not.toHaveBeenCalled();
});

it('never falls back to a configured remote service when a personal voice fails', async () => {
  enable();
  const { UserSpeechProvider } = await import('@/services/tts/providers/userSpeech');
  const fetchSpy = vi.spyOn(globalThis, 'fetch');
  call.mockRejectedValue(new Error('MODEL_NOT_INSTALLED'));
  const provider = new UserSpeechProvider(
    () => [
      {
        id: 'remote',
        name: 'Remote',
        baseUrl: 'https://example.invalid/v1',
        model: 'tts',
        voices: 'alloy',
        addedAt: 0,
        updatedAt: 0,
      },
    ],
    async () => true,
  );
  await expect(
    provider.synthesize(
      {
        lang: 'en',
        text: 'Private book text.',
        voice: personalVoiceId(status.profiles[0]!),
        pitch: 1,
      },
      new AbortController().signal,
    ),
  ).rejects.toThrow('MODEL_NOT_INSTALLED');
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(provider.cacheable).toBe(true);
  expect(provider.serialDownload).toBe(true);
  fetchSpy.mockRestore();
});

it('prefetches upcoming listen sentences once, serves a fresh ArrayBuffer copy, and deduplicates', async () => {
  enable();
  const raw = new Uint8Array(64);
  raw.set([82, 73, 70, 70]);
  call.mockResolvedValue({ audio: Buffer.from(raw).toString('base64') });

  const provider = new PersonalSpeechProvider();
  const voice = personalVoiceId(status.profiles[0]!);
  const delivered: string[] = [];
  const abort = new AbortController();

  provider.prefetch(
    [
      { lang: 'en', text: 'First sentence.', voice, pitch: 1 },
      { lang: 'en', text: 'Second sentence.', voice, pitch: 1 },
      { lang: 'en', text: 'First sentence.', voice, pitch: 1 },
    ],
    'listen',
    abort.signal,
    { onDelivered: (req) => delivered.push(req.text) },
  );

  const first = await provider.synthesize(
    { lang: 'en', text: 'First sentence.', voice, pitch: 1 },
    abort.signal,
  );
  const second = await provider.synthesize(
    { lang: 'en', text: 'Second sentence.', voice, pitch: 1 },
    abort.signal,
  );

  expect(call).toHaveBeenCalledTimes(2);
  expect(delivered).toEqual(['First sentence.', 'Second sentence.']);
  expect(first.audio.byteLength).toBe(64);
  expect(second.audio.byteLength).toBe(64);
  expect(first.audio).not.toBe(second.audio);
});
