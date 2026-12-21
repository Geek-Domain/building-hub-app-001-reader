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
import {
  SUPERTONIC_VOICES,
  SupertonicSpeechProvider,
  getSupertonicVoiceStatus,
  installSupertonicModel,
  isSupertonicVoiceId,
} from '@/services/tts/providers/supertonic';
import { UserSpeechProvider } from '@/services/tts/providers/userSpeech';

function makeWavBase64(sampleCount = 8): string {
  const bytes = new Uint8Array(44 + sampleCount * 2);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  bytes.set([0x57, 0x41, 0x56, 0x45], 8); // WAVE
  bytes.set(new TextEncoder().encode('fmt '), 12);
  bytes.set(new TextEncoder().encode('data'), 36);
  const header = new DataView(bytes.buffer);
  header.setUint32(4, bytes.length - 8, true);
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, 24000, true);
  header.setUint32(28, 48000, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  header.setUint32(40, sampleCount * 2, true);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

describe('KokoroSpeechProvider and UserSpeechProvider routing', () => {
  it('does not submit later chunks after cancellation', async () => {
    const controller = new AbortController();
    let calls = 0;
    invokeMock.mockImplementation(async (_cmd, { payload }) => {
      if (payload.action === 'kokoro_synthesize') {
        calls++;
        controller.abort();
        return { audio: makeWavBase64() };
      }
      return undefined;
    });
    await expect(
      new KokoroSpeechProvider().synthesize(
        { text: 'Long paragraph. '.repeat(100), voice: 'kokoro:3', lang: 'en-US', pitch: 1 },
        controller.signal,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls).toBe(1);
  });

  it('synthesizes every part of a long paragraph in bounded native requests', async () => {
    const texts: string[] = [];
    invokeMock.mockImplementation(async (_cmd, { payload }) => {
      if (payload.action === 'kokoro_synthesize') {
        texts.push(payload.text);
        return { audio: makeWavBase64() };
      }
      return undefined;
    });
    const text = 'A long paragraph with every word preserved. '.repeat(110);
    const result = await new KokoroSpeechProvider().synthesize(
      { text, voice: 'kokoro:3', lang: 'en-US', pitch: 1 },
      new AbortController().signal,
    );
    expect(texts.length).toBeGreaterThan(1);
    expect(texts.every((part) => part.length <= 320)).toBe(true);
    expect(texts.join('')).toBe(text);
    expect(result.audio.byteLength).toBe(44 + 16 * texts.length);
    expect(new DataView(result.audio).getUint32(40, true)).toBe(16 * texts.length);
  });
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

  it('shutdown cancels native lookahead and invalidates queued work and late audio', async () => {
    let finish!: (value: { audio: string }) => void;
    invokeMock.mockImplementation(async (_cmd, { payload }) => {
      if (payload.action === 'kokoro_status') return { supported: true, installed: true };
      if (payload.action === 'kokoro_synthesize') {
        return new Promise<{ audio: string }>((resolve) => {
          finish = resolve;
        });
      }
      return undefined;
    });
    const provider = new KokoroSpeechProvider();
    await provider.init();
    const delivered = vi.fn();
    provider.prefetch(
      ['First.', 'Second.'].map((text) => ({ text, voice: 'kokoro:3', lang: 'en-US', pitch: 1 })),
      'listen',
      new AbortController().signal,
      { onDelivered: delivered },
    );
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    await provider.shutdown();
    expect(invokeMock).toHaveBeenCalledWith('plugin:native-tts|personal_voice', {
      payload: expect.objectContaining({ action: 'cancel' }),
    });
    finish({ audio: makeWavBase64() });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(delivered).not.toHaveBeenCalled();
    expect(
      invokeMock.mock.calls.filter(([, args]) => args.payload.action === 'kokoro_synthesize'),
    ).toHaveLength(1);
    await expect(
      provider.synthesize(
        { text: 'Stopped.', voice: 'kokoro:3', lang: 'en-US', pitch: 1 },
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    invokeMock.mockImplementation(async (_cmd, { payload }) => {
      if (payload.action === 'kokoro_status') return { supported: true, installed: true };
      if (payload.action === 'kokoro_synthesize') return { audio: makeWavBase64() };
      return undefined;
    });
    expect(await provider.init()).toBe(true);
    const fresh = await provider.synthesize(
      { text: 'Fresh.', voice: 'kokoro:3', lang: 'en-US', pitch: 1 },
      new AbortController().signal,
    );
    expect(fresh.audio.byteLength).toBe(60);
  });

  it('an old cached waiter cannot evict the same key from a new lifecycle', async () => {
    let finishOld!: (value: { audio: string }) => void;
    let calls = 0;
    invokeMock.mockImplementation(async (_cmd, { payload }) => {
      if (payload.action === 'kokoro_status') return { supported: true, installed: true };
      if (payload.action === 'kokoro_synthesize') {
        calls++;
        if (calls === 1)
          return new Promise<{ audio: string }>((resolve) => {
            finishOld = resolve;
          });
        return { audio: makeWavBase64() };
      }
      return undefined;
    });
    const provider = new KokoroSpeechProvider();
    await provider.init();
    const request = { text: 'Same key.', voice: 'kokoro:3', lang: 'en-US', pitch: 1 };
    const signal = new AbortController().signal;
    provider.prefetch([request], 'listen', signal);
    await vi.waitFor(() => expect(calls).toBe(1));
    const oldWaiter = provider.synthesize(request, signal);
    const oldRejected = expect(oldWaiter).rejects.toMatchObject({ name: 'AbortError' });
    await provider.shutdown();
    await provider.init();
    const delivered = vi.fn();
    provider.prefetch([request], 'listen', signal, { onDelivered: delivered });
    await vi.waitFor(() => expect(delivered).toHaveBeenCalledOnce());
    finishOld({ audio: makeWavBase64() });
    await oldRejected;
    expect((await provider.synthesize(request, signal)).audio.byteLength).toBe(60);
    expect(calls).toBe(2);
  });

  it('routes supertonic, kokoro, personal, and remote custom voices cleanly in UserSpeechProvider', async () => {
    const wavB64 = makeWavBase64();
    const fp = 'a'.repeat(64);
    invokeMock.mockImplementation(async (_cmd, { payload }) => {
      if (payload.action === 'supertonic_status') {
        return {
          supported: true,
          installed: true,
          modelBytes: 84692981,
          modelId: 'sherpa-onnx-supertonic-tts-int8-2026-03-06',
        };
      }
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
      if (
        payload.action === 'supertonic_synthesize' ||
        payload.action === 'kokoro_synthesize' ||
        payload.action === 'synthesize'
      ) {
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
    expect(voices).toHaveLength(38);

    const groups = userProvider.groupVoices(voices);
    expect(groups.map((g) => g.id)).toEqual(['supertonic-tts', 'kokoro-tts', 'personal-tts']);

    const ac = new AbortController();
    await userProvider.synthesize(
      { lang: 'en', voice: 'supertonic:4', text: 'Fast offline.', pitch: 1 },
      ac.signal,
    );
    expect(invokeMock).toHaveBeenLastCalledWith(
      'plugin:native-tts|personal_voice',
      expect.objectContaining({
        payload: expect.objectContaining({ action: 'supertonic_synthesize', id: '4' }),
      }),
    );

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

  it('exposes 10 Supertonic fast voices, queries status, installs, and synthesizes offline', async () => {
    expect(SUPERTONIC_VOICES).toHaveLength(10);
    expect(isSupertonicVoiceId('supertonic:0')).toBe(true);
    expect(isSupertonicVoiceId('supertonic:9')).toBe(true);
    expect(isSupertonicVoiceId('supertonic:10')).toBe(false);
    expect(isSupertonicVoiceId('kokoro:0')).toBe(false);

    const wavB64 = makeWavBase64();
    invokeMock.mockImplementation(async (_cmd, { payload }) => {
      if (payload.action === 'supertonic_status') {
        return {
          supported: true,
          installed: true,
          modelBytes: 84692981,
          modelId: 'sherpa-onnx-supertonic-tts-int8-2026-03-06',
        };
      }
      if (payload.action === 'supertonic_synthesize') return { audio: wavB64 };
      return undefined;
    });

    const status = await getSupertonicVoiceStatus();
    expect(status.installed).toBe(true);
    await installSupertonicModel('sup-install');
    expect(invokeMock).toHaveBeenCalledWith('plugin:native-tts|personal_voice', {
      payload: { action: 'supertonic_install', requestId: 'sup-install' },
    });

    const provider = new SupertonicSpeechProvider();
    expect(await provider.init()).toBe(true);
    const res = await provider.synthesize(
      { lang: 'en-US', voice: 'supertonic:2', text: 'Zero OOV delay.', pitch: 1 },
      new AbortController().signal,
    );
    expect(res.audio.byteLength).toBe(60);
    await provider.shutdown();
    expect(invokeMock).toHaveBeenCalledWith('plugin:native-tts|personal_voice', {
      payload: { action: 'supertonic_release' },
    });
  });

  it('caps background preloads at 2 without evicting foreground sentences', async () => {
    const synthTexts: string[] = [];
    invokeMock.mockImplementation(async (_cmd, { payload }) => {
      if (payload.action === 'kokoro_status') return { supported: true, installed: true };
      if (payload.action === 'kokoro_synthesize') {
        synthTexts.push(payload.text);
        return { audio: makeWavBase64() };
      }
      return undefined;
    });

    const provider = new KokoroSpeechProvider();
    await provider.init();
    const signal = new AbortController().signal;
    const s1 = { lang: 'en-US', voice: 'kokoro:3', text: 'Foreground sentence 1.', pitch: 1 };
    const s2 = { lang: 'en-US', voice: 'kokoro:3', text: 'Foreground sentence 2.', pitch: 1 };
    provider.prefetch([s1, s2], 'listen', signal);

    const bgSignal = new AbortController().signal;
    for (let i = 1; i <= 20; i++) {
      provider.prefetch(
        [{ lang: 'en-US', voice: 'kokoro:3', text: `Background paragraph ${i}.`, pitch: 1 }],
        'listen',
        bgSignal,
        { background: true },
      );
    }

    await vi.waitFor(() => expect(synthTexts).toHaveLength(4));
    expect(synthTexts).toEqual([
      'Foreground sentence 1.',
      'Foreground sentence 2.',
      'Background paragraph 1.',
      'Background paragraph 2.',
    ]);

    const res1 = await provider.synthesize(s1, signal);
    const res2 = await provider.synthesize(s2, signal);
    expect(res1.audio.byteLength).toBe(60);
    expect(res2.audio.byteLength).toBe(60);
    expect(synthTexts).toHaveLength(4);
  });

  it('preempts running background preload when a live sentence is requested', async () => {
    const events: string[] = [];
    const resolvers = new Map<
      string,
      { resolve: (v: { audio: string }) => void; reject: (e: unknown) => void }
    >();

    invokeMock.mockImplementation((_cmd, { payload }) => {
      if (payload.action === 'kokoro_status')
        return Promise.resolve({ supported: true, installed: true });
      if (payload.action === 'kokoro_synthesize') {
        events.push(`synth:${payload.text}`);
        return new Promise<{ audio: string }>((resolve, reject) => {
          resolvers.set(payload.requestId, { resolve, reject });
        });
      }
      if (payload.action === 'cancel') {
        events.push(`cancel:${payload.requestId}`);
        const pending = resolvers.get(payload.requestId);
        pending?.reject(new Error('VOICE_CANCELLED'));
        return Promise.resolve(undefined);
      }
      return Promise.resolve(undefined);
    });

    const provider = new KokoroSpeechProvider();
    await provider.init();
    const bgSignal = new AbortController().signal;
    provider.prefetch(
      [
        { lang: 'en-US', voice: 'kokoro:3', text: 'Bg 1.', pitch: 1 },
        { lang: 'en-US', voice: 'kokoro:3', text: 'Bg 2.', pitch: 1 },
      ],
      'listen',
      bgSignal,
      { background: true },
    );

    await vi.waitFor(() => expect(events).toEqual(['synth:Bg 1.']));

    const livePromise = provider.synthesize(
      { lang: 'en-US', voice: 'kokoro:3', text: 'Live now.', pitch: 1 },
      new AbortController().signal,
    );

    await vi.waitFor(() => expect(events.some((e) => e.startsWith('cancel:'))).toBe(true));
    await vi.waitFor(() => expect(events).toContain('synth:Live now.'));

    const liveReqId = Array.from(resolvers.keys())[1]!;
    resolvers.get(liveReqId)!.resolve({ audio: makeWavBase64() });
    const liveRes = await livePromise;
    expect(liveRes.audio.byteLength).toBe(60);

    await vi.waitFor(() => expect(events).toContain('synth:Bg 2.'));
    expect(events.indexOf('synth:Live now.')).toBeLessThan(events.indexOf('synth:Bg 2.'));
  });

  it('runs foreground prefetch ahead of queued background preloads', async () => {
    const order: string[] = [];
    const queue: Array<(v: { audio: string }) => void> = [];

    invokeMock.mockImplementation((_cmd, { payload }) => {
      if (payload.action === 'kokoro_status')
        return Promise.resolve({ supported: true, installed: true });
      if (payload.action === 'kokoro_synthesize') {
        order.push(payload.text);
        return new Promise<{ audio: string }>((resolve) => {
          queue.push(resolve);
        });
      }
      return Promise.resolve(undefined);
    });

    const provider = new KokoroSpeechProvider();
    await provider.init();
    const signal = new AbortController().signal;

    const firstLive = provider.synthesize(
      { lang: 'en-US', voice: 'kokoro:3', text: 'Curr S1.', pitch: 1 },
      signal,
    );
    await vi.waitFor(() => expect(order).toEqual(['Curr S1.']));

    provider.prefetch(
      [{ lang: 'en-US', voice: 'kokoro:3', text: 'Next Para.', pitch: 1 }],
      'listen',
      signal,
      { background: true },
    );
    provider.prefetch(
      [{ lang: 'en-US', voice: 'kokoro:3', text: 'Curr S2.', pitch: 1 }],
      'listen',
      signal,
    );

    queue[0]!({ audio: makeWavBase64() });
    await firstLive;

    await vi.waitFor(() => expect(order).toEqual(['Curr S1.', 'Curr S2.']));
    queue[1]!({ audio: makeWavBase64() });

    await vi.waitFor(() => expect(order).toEqual(['Curr S1.', 'Curr S2.', 'Next Para.']));
    queue[2]!({ audio: makeWavBase64() });
  });
});
