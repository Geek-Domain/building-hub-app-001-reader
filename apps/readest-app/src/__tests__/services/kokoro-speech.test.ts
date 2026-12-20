// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invokeMock = vi.hoisted(() => vi.fn());
const fetchMock = vi.hoisted(() => vi.fn());

vi.mock('@tauri-apps/api/core', () => ({
  invoke: invokeMock,
}));

vi.mock('@/services/buildingHub', () => ({
  isBuildingHub: () => true,
}));

vi.mock('@/services/environment', () => ({
  isTauriAppPlatform: () => true,
}));

vi.mock('@/services/ai/utils/httpFetch', () => ({
  getAIFetch: () => fetchMock,
}));

import {
  KOKORO_VOICES,
  KokoroSpeechProvider,
  getKokoroVoiceStatus,
  installKokoroModel,
  isKokoroVoiceId,
} from '@/services/tts/providers/kokoro';
import { UserSpeechProvider } from '@/services/tts/providers/userSpeech';

function makeWavBase64(sampleCount = 8): string {
  const bytes = new Uint8Array(44 + sampleCount * 2);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  bytes.set([0x57, 0x41, 0x56, 0x45], 8); // WAVE
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

describe('KokoroSpeechProvider and UserSpeechProvider routing', () => {
  beforeEach(() => {
    invokeMock.mockReset();
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('exposes 27 English US/UK Kokoro voices and validates voice IDs', () => {
    expect(KOKORO_VOICES).toHaveLength(27);
    expect(KOKORO_VOICES.some((v) => v.lang === 'en-US')).toBe(true);
    expect(KOKORO_VOICES.some((v) => v.lang === 'en-GB')).toBe(true);
    expect(isKokoroVoiceId('kokoro:0')).toBe(true);
    expect(isKokoroVoiceId('kokoro:27')).toBe(true);
    expect(isKokoroVoiceId('kokoro:28')).toBe(false);
    expect(isKokoroVoiceId('personal:abc:123')).toBe(false);
  });

  it('queries native status and installs Kokoro model via native-tts plugin', async () => {
    invokeMock
      .mockResolvedValueOnce({
        supported: true,
        installed: true,
        modelBytes: 132353410,
        modelId: 'kokoro-int8-multi-lang-v1_0',
      })
      .mockResolvedValueOnce(undefined);

    const status = await getKokoroVoiceStatus();
    expect(status.installed).toBe(true);
    expect(invokeMock).toHaveBeenCalledWith('plugin:native-tts|personal_voice', {
      payload: { action: 'kokoro_status' },
    });

    await installKokoroModel('req-install');
    expect(invokeMock).toHaveBeenCalledWith('plugin:native-tts|personal_voice', {
      payload: { action: 'kokoro_install', requestId: 'req-install' },
    });
  });

  it('synthesizes Kokoro speech, prefetches lookahead, returns fresh copies, and cancels cleanly', async () => {
    const wavB64 = makeWavBase64();
    invokeMock.mockImplementation(async (_cmd, { payload }) => {
      if (payload.action === 'kokoro_status') {
        return {
          supported: true,
          installed: true,
          modelBytes: 132353410,
          modelId: 'kokoro-int8-multi-lang-v1_0',
        };
      }
      if (payload.action === 'kokoro_synthesize') {
        return { audio: wavB64 };
      }
      return undefined;
    });

    const provider = new KokoroSpeechProvider();
    expect(await provider.init()).toBe(true);
    expect(await provider.getAllVoices()).toHaveLength(27);

    const ac = new AbortController();
    const delivered: ArrayBuffer[] = [];
    provider.prefetch(
      [
        { lang: 'en-US', voice: 'kokoro:3', text: 'First sentence.', pitch: 1 },
        { lang: 'en-GB', voice: 'kokoro:21', text: 'Second sentence.', pitch: 1 },
      ],
      'listen',
      ac.signal,
      { onDelivered: (_req, res) => delivered.push(res.audio) },
    );

    const res1 = await provider.synthesize(
      { lang: 'en-US', voice: 'kokoro:3', text: 'First sentence.', pitch: 1 },
      ac.signal,
    );
    expect(res1.audio.byteLength).toBe(60);
    if (delivered[0]) {
      expect(res1.audio).not.toBe(delivered[0]);
    }
    expect(invokeMock).toHaveBeenCalledWith(
      'plugin:native-tts|personal_voice',
      expect.objectContaining({
        payload: expect.objectContaining({
          action: 'kokoro_synthesize',
          id: '3',
          text: 'First sentence.',
        }),
      }),
    );

    await provider.shutdown();
    expect(invokeMock).toHaveBeenCalledWith('plugin:native-tts|personal_voice', {
      payload: { action: 'kokoro_release' },
    });
  });

  it('routes kokoro, personal, and remote custom voices cleanly in UserSpeechProvider', async () => {
    const wavB64 = makeWavBase64();
    const fp = 'a'.repeat(64);
    invokeMock.mockImplementation(async (_cmd, { payload }) => {
      if (payload.action === 'kokoro_status') {
        return {
          supported: true,
          installed: true,
          modelBytes: 132353410,
          modelId: 'kokoro-int8-multi-lang-v1_0',
        };
      }
      if (payload.action === 'status') {
        return {
          supported: true,
          installed: true,
          modelBytes: 98337865,
          modelId: 'pocket',
          profiles: [{ id: 'own', name: 'My Voice', lang: 'en', fingerprint: fp, ready: true }],
        };
      }
      if (payload.action === 'kokoro_synthesize' || payload.action === 'synthesize') {
        return { audio: wavB64 };
      }
      return undefined;
    });

    const userProvider = new UserSpeechProvider(
      () => [],
      async () => true,
    );
    expect(await userProvider.init()).toBe(true);
    const voices = await userProvider.getAllVoices();
    expect(voices).toHaveLength(28);

    const groups = userProvider.groupVoices(voices);
    expect(groups.map((g) => g.id)).toEqual(['kokoro-tts', 'personal-tts']);

    const ac = new AbortController();
    await userProvider.synthesize(
      { lang: 'en', voice: 'kokoro:26', text: 'British accent.', pitch: 1 },
      ac.signal,
    );
    expect(invokeMock).toHaveBeenLastCalledWith(
      'plugin:native-tts|personal_voice',
      expect.objectContaining({
        payload: expect.objectContaining({ action: 'kokoro_synthesize', id: '26' }),
      }),
    );

    await userProvider.synthesize(
      { lang: 'en', voice: `personal:own:${fp}`, text: 'Personal voice.', pitch: 1 },
      ac.signal,
    );
    expect(invokeMock).toHaveBeenLastCalledWith(
      'plugin:native-tts|personal_voice',
      expect.objectContaining({
        payload: expect.objectContaining({ action: 'synthesize', id: 'own' }),
      }),
    );
  });
});
