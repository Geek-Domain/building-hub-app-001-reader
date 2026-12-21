// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const edgeProtocols: string[] = [];
const createAudioDataMock = vi.hoisted(() => vi.fn());
const getAccessTokenMock = vi.hoisted(() => vi.fn(async () => 'token'));
const isTauriAppPlatformMock = vi.hoisted(() => vi.fn(() => false));

vi.mock('@/libs/edgeTTS', () => ({
  EdgeSpeechTTS: class {
    constructor(protocol = 'wss') {
      edgeProtocols.push(protocol);
    }
    createAudioData = createAudioDataMock;
  },
}));

vi.mock('@/services/environment', () => ({
  isTauriAppPlatform: isTauriAppPlatformMock,
}));

vi.mock('@/store/settingsStore', () => ({
  useSettingsStore: {
    getState: () => ({ settings: { globalViewSettings: { ttsRate: 1.0 } } }),
  },
}));

vi.mock('@/utils/access', () => ({
  getAccessToken: getAccessTokenMock,
}));

vi.mock('@/services/tts/NativeTTSClient', () => ({
  NativeTTSClient: class {},
}));

vi.mock('@/services/tts/TTSSessionManager', () => ({
  asTTSController: () => null,
  ttsSessionManager: { getActiveSession: () => null },
}));

vi.mock('@/services/tts/providers/readest', () => ({
  fetchReadestVoicePreview: vi.fn(),
}));

import { playVoicePreview } from '@/services/tts/voicePreview';

class FakeAudio {
  src = '';
  defaultPlaybackRate = 1;
  playbackRate = 1;
  onplaying: (() => void) | null = null;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  pause() {}
  play() {
    queueMicrotask(() => {
      this.onplaying?.();
      this.onended?.();
    });
    return Promise.resolve();
  }
}

beforeEach(() => {
  edgeProtocols.length = 0;
  createAudioDataMock.mockReset();
  getAccessTokenMock.mockReset().mockResolvedValue('token');
  isTauriAppPlatformMock.mockReset().mockReturnValue(false);
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL: vi.fn(() => 'blob:preview'),
    revokeObjectURL: vi.fn(),
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('plays Edge TTS voice previews over free wss when Building Hub mode is enabled', async () => {
  vi.stubEnv('NEXT_PUBLIC_BUILDING_HUB', 'true');
  createAudioDataMock.mockResolvedValue({ data: new ArrayBuffer(8), boundaries: [] });
  const onStart = vi.fn();
  const controller = new AbortController();

  await playVoicePreview(
    {
      engine: 'edge-tts',
      voiceId: 'en-GB-LibbyNeural',
      lang: 'en-GB',
      text: 'Hello from Building Hub Reader.',
    },
    controller.signal,
    { onStart },
  );

  expect(edgeProtocols).toEqual(['wss']);
  expect(createAudioDataMock).toHaveBeenCalledWith(
    {
      lang: 'en-GB',
      text: 'Hello from Building Hub Reader.',
      voice: 'en-GB-LibbyNeural',
      rate: 1,
      pitch: 1,
    },
    controller.signal,
  );
  expect(onStart).toHaveBeenCalledTimes(1);
});

it('retries transient wss errors in synthesizeEdge and succeeds without https proxy fallback', async () => {
  vi.stubEnv('NEXT_PUBLIC_BUILDING_HUB', 'true');
  vi.useFakeTimers();
  createAudioDataMock
    .mockRejectedValueOnce(new Error('WebSocket error occurred: 429 Too Many Requests'))
    .mockResolvedValueOnce({ data: new ArrayBuffer(8), boundaries: [] });
  const onStart = vi.fn();

  const promise = playVoicePreview(
    {
      engine: 'edge-tts',
      voiceId: 'en-NG-AbeoNeural',
      lang: 'en-NG',
      text: 'Hello from Building Hub Reader.',
    },
    new AbortController().signal,
    { onStart },
  );
  await vi.runAllTimersAsync();
  await promise;

  expect(edgeProtocols).toEqual(['wss', 'wss']);
  expect(createAudioDataMock).toHaveBeenCalledTimes(2);
  expect(getAccessTokenMock).not.toHaveBeenCalled();
  expect(onStart).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
});

it('stops retrying immediately when signal aborts and never falls back to https in Building Hub', async () => {
  vi.stubEnv('NEXT_PUBLIC_BUILDING_HUB', 'true');
  const controller = new AbortController();
  createAudioDataMock.mockImplementation(async () => {
    controller.abort();
    throw new Error('WebSocket error occurred: offline');
  });

  await expect(
    playVoicePreview(
      {
        engine: 'edge-tts',
        voiceId: 'en-GB-LibbyNeural',
        lang: 'en-GB',
        text: 'Hello from Building Hub Reader.',
      },
      controller.signal,
    ),
  ).rejects.toThrow('WebSocket error occurred: offline');

  expect(edgeProtocols).toEqual(['wss']);
  expect(createAudioDataMock).toHaveBeenCalledTimes(1);
  expect(getAccessTokenMock).not.toHaveBeenCalled();
});
