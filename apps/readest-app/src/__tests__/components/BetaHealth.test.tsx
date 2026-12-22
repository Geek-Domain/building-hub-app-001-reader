// @vitest-environment happy-dom
import { type ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import BetaHealth from '@/components/BetaHealth';

const state = vi.hoisted(() => ({
  saveFile: vi.fn(),
  kokoro: vi.fn(),
  pocket: vi.fn(),
  outputs: vi.fn(),
  estimate: vi.fn(),
}));

vi.mock('@/context/EnvContext', () => ({
  useEnv: () => ({ appService: { saveFile: state.saveFile } }),
}));
vi.mock('@/hooks/useTranslation', () => ({ useTranslation: () => (s: string) => s }));
vi.mock('@/components/Dialog', () => ({
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/services/tts/providers/kokoro', () => ({ getKokoroVoiceStatus: state.kokoro }));
vi.mock('@/services/tts/providers/personal', () => ({ getPersonalVoiceStatus: state.pocket }));
vi.mock('@/services/tts/providers/supertonic', () => ({
  getSupertonicVoiceStatus: async () => ({ supported: true, installed: false }),
}));

beforeEach(() => {
  vi.stubGlobal('navigator', {
    mediaDevices: { enumerateDevices: state.outputs },
    storage: { estimate: state.estimate },
  });
  state.outputs.mockResolvedValue([
    { kind: 'audioinput' },
    { kind: 'audiooutput', label: 'Private headphones', deviceId: 'private-id' },
  ]);
  state.estimate.mockResolvedValue({ usage: 1024 ** 2, quota: 4 * 1024 ** 2 });
  state.kokoro.mockResolvedValue({ supported: true, installed: true });
  state.pocket.mockResolvedValue({
    supported: true,
    installed: true,
    profiles: [{ name: 'Private narrator', ready: false }],
  });
  state.saveFile.mockResolvedValue(true);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('checks locally and exports only the visible diagnostic fields on request', async () => {
  render(<BetaHealth onClose={vi.fn()} />);
  await screen.findByText('Needs a voice sample');
  screen.getByText('1 MiB / 4 MiB');
  expect(state.saveFile).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Export report' }));
  const [file, text] = state.saveFile.mock.calls[0]!;
  expect(file).toBe('beta-health.txt');
  expect(text).toContain('Audio outputs: 1');
  expect(text).toContain('Kokoro: Installed');
  expect(text).toContain('Supertonic: Not installed');
  expect(text).not.toMatch(/private|deviceId|fingerprint/i);
});

it('isolates failed probes, handles hidden devices and retries without exposing errors', async () => {
  state.outputs.mockResolvedValue([]);
  state.estimate.mockRejectedValue(new Error('private-path'));
  state.kokoro.mockRejectedValueOnce(new Error('private-path'));
  state.pocket.mockResolvedValue({ supported: false, installed: false, profiles: [] });
  state.saveFile.mockResolvedValue(false);
  render(<BetaHealth onClose={vi.fn()} />);
  await screen.findByText('Not listed');
  expect(screen.queryByText('Installed')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Export report' }));
  await screen.findByText('Report was not saved.');
  expect(state.saveFile.mock.calls[0]![1]).not.toContain('private-path');
  fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
  await screen.findByText('Installed');
  expect(state.kokoro).toHaveBeenCalledTimes(2);
});

it('offers a tone only after a tap and explains unavailable audio', async () => {
  vi.stubGlobal('AudioContext', undefined);
  render(<BetaHealth onClose={vi.fn()} />);
  const button = await screen.findByRole('button', { name: 'Play test tone' });
  expect(screen.queryByText(/Could not play/)).toBeNull();
  fireEvent.click(button);
  await screen.findByText(/Could not play the tone/);
});
