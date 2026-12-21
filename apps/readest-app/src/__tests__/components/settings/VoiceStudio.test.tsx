// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
const state = vi.hoisted(() => ({
  installed: false,
  ready: false,
  command: vi.fn().mockResolvedValue(undefined),
  save: vi.fn().mockResolvedValue(undefined),
  synth: vi.fn().mockResolvedValue({ audio: new ArrayBuffer(44), boundaries: [] }),
  deleteLocal: vi.fn().mockResolvedValue(undefined),
  setDefault: vi.fn(),
}));
vi.mock('@/hooks/useTranslation', () => ({ useTranslation: () => (value: string) => value }));
vi.mock('@/hooks/useKeyDownActions', () => ({ useKeyDownActions: () => {} }));
vi.mock('@/services/tts/TTSUtils', () => ({ TTSUtils: { setDefaultVoice: state.setDefault } }));
vi.mock('@/services/tts/providers/personal', () => ({
  getPersonalVoiceStatus: async () => ({
    supported: true,
    installed: state.installed,
    modelBytes: 98336520,
    modelId: 'pocket',
    profiles: state.ready
      ? [{ id: 'own', name: 'My recording', lang: 'en', fingerprint: 'a'.repeat(64), ready: true }]
      : [],
  }),
  personalVoiceCommand: state.command,
  savePersonalNarrationReference: async (...args: unknown[]) => {
    await state.save(...args);
    state.ready = true;
  },
  personalVoiceId: () => `personal:own:${'a'.repeat(64)}`,
  PersonalSpeechProvider: class {
    synthesize = state.synth;
  },
}));
vi.mock('@/services/tts/personalVoice', () => ({
  listPersonalVoices: async () => [
    {
      id: 'own',
      name: 'My recording',
      source: new Blob(['original']),
      excerpt: new Blob(['excerpt']),
      duration: 60,
      start: 2,
      end: 12,
      rms: 0.2,
      clippedFraction: 0,
    },
  ],
  deletePersonalVoice: state.deleteLocal,
  savePersonalVoice: vi.fn(),
  decodeVoiceSource: vi.fn(),
  prepareVoiceExcerpt: vi.fn(),
}));
import VoiceStudio from '@/components/settings/VoiceStudio';
beforeEach(() => {
  state.installed = false;
  state.ready = false;
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => 'blob:test');
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);
it('explains that installing Pocket needs a recording and guides users to add one', async () => {
  state.installed = true;
  render(<VoiceStudio onBack={() => {}} />);
  expect(
    await screen.findByText(/Pocket TTS is installed\. It does not include preset voices/),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Add your voice' }));
  expect(document.activeElement).toBe(screen.getByLabelText('Voice name'));
  expect(state.command).not.toHaveBeenCalled();
  expect(state.synth).not.toHaveBeenCalled();
});
it('does not offer narration selection before a model and generated profile are ready', async () => {
  render(<VoiceStudio onBack={() => {}} />);
  await screen.findByText('My recording');
  expect(screen.queryByText('Use for English narration')).toBeNull();
  expect(screen.queryByText('Generate narration preview')).toBeNull();
  expect(await screen.findByText('Install offline voice model (94 MB)')).toBeTruthy();
  expect(state.save).not.toHaveBeenCalled();
  expect(state.command).not.toHaveBeenCalled();
});
it('generates a native preview before allowing the saved recording to become a narration default', async () => {
  state.installed = true;
  render(<VoiceStudio onBack={() => {}} />);
  fireEvent.click(await screen.findByText('Generate narration preview'));
  expect(state.setDefault).not.toHaveBeenCalled();
  await screen.findByLabelText('Generated narration preview');
  expect(state.save).toHaveBeenCalledWith('own', 'My recording', expect.any(Blob));
  fireEvent.click(await screen.findByText('Use for English narration'));
  expect(state.setDefault).toHaveBeenCalledWith(
    'custom-tts',
    'en',
    `personal:own:${'a'.repeat(64)}`,
  );
  expect(state.synth).toHaveBeenCalledWith(
    expect.objectContaining({
      text: 'This is an offline preview of my personal narration voice.',
      lang: 'en',
    }),
    expect.any(AbortSignal),
  );
});
it('deletes both native reference and original only after confirmation', async () => {
  state.installed = true;
  state.ready = true;
  render(<VoiceStudio onBack={() => {}} />);
  fireEvent.click(await screen.findByText('Delete'));
  expect(state.deleteLocal).not.toHaveBeenCalled();
  expect(state.command).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Confirm deletion'));
  await waitFor(() => expect(state.command).toHaveBeenCalledWith({ action: 'delete', id: 'own' }));
  expect(state.deleteLocal).toHaveBeenCalledWith('own');
});
it('triggers model install cleanly even when crypto.randomUUID is unavailable', async () => {
  const desc = Object.getOwnPropertyDescriptor(globalThis.crypto, 'randomUUID');
  Object.defineProperty(globalThis.crypto, 'randomUUID', { value: undefined, configurable: true });
  try {
    render(<VoiceStudio onBack={() => {}} />);
    fireEvent.click(await screen.findByText('Install offline voice model (94 MB)'));
    await waitFor(() =>
      expect(state.command).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'install', requestId: expect.any(String) }),
      ),
    );
  } finally {
    if (desc) Object.defineProperty(globalThis.crypto, 'randomUUID', desc);
  }
});
