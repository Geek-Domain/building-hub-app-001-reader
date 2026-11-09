import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import VoiceStudio from '@/components/settings/VoiceStudio';
import { listPersonalVoices, deletePersonalVoice } from '@/services/tts/personalVoice';
vi.mock('@/hooks/useTranslation', () => ({ useTranslation: () => (text: string) => text }));
vi.mock('@/hooks/useKeyDownActions', () => ({ useKeyDownActions: () => {} }));

function recording(seconds = 30) {
  const rate = 8000,
    samples = rate * seconds,
    bytes = new ArrayBuffer(44 + samples * 2),
    v = new DataView(bytes);
  const ascii = (at: number, text: string) =>
    [...text].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  ascii(0, 'RIFF');
  v.setUint32(4, 36 + samples * 2, true);
  ascii(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  ascii(36, 'data');
  v.setUint32(40, samples * 2, true);
  for (let i = 0; i < samples; i++)
    v.setInt16(44 + i * 2, Math.sin((i * 2 * Math.PI * 220) / rate) * 6000, true);
  return new File([bytes], 'synthetic-test.wav', { type: 'audio/wav' });
}
afterEach(async () => {
  cleanup();
  for (const voice of await listPersonalVoices()) await deletePersonalVoice(voice.id);
});
it('imports, trims, previews, saves and deletes real local audio without a network request', async () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch');
  render(<VoiceStudio onBack={() => {}} />);
  fireEvent.change(screen.getByLabelText('Voice name'), { target: { value: 'Local test voice' } });
  fireEvent.change(screen.getByLabelText('Record or import audio'), {
    target: { files: [recording()] },
  });
  await waitFor(() => expect(screen.queryByText('Prepare excerpt')).not.toBeNull());
  fireEvent.change(screen.getByLabelText('Start (seconds)'), { target: { value: '2' } });
  fireEvent.change(screen.getByLabelText('End (seconds)'), { target: { value: '12' } });
  fireEvent.click(screen.getByText('Prepare excerpt'));
  expect(screen.getByLabelText('Prepared voice excerpt').getAttribute('src')).toMatch(/^blob:/);
  fireEvent.click(screen.getByText('Save voice recording'));
  await waitFor(() => expect(screen.queryByText('Local test voice')).not.toBeNull());
  const saved = await listPersonalVoices();
  expect(saved).toHaveLength(1);
  expect(saved[0]!.source.size).toBe(recording().size);
  expect(saved[0]!.excerpt.size).toBe(44 + 24000 * 10 * 2);
  expect(saved[0]!.start).toBe(2);
  expect(saved[0]!.end).toBe(12);
  expect(screen.queryByText(/Offline personal narration requires/)).not.toBeNull();
  fireEvent.click(screen.getByText('Delete'));
  expect(await listPersonalVoices()).toHaveLength(1);
  fireEvent.click(screen.getByText('Confirm deletion'));
  await waitFor(async () => expect(await listPersonalVoices()).toHaveLength(0));
  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
});
it('rejects a short recording and never persists it', async () => {
  render(<VoiceStudio onBack={() => {}} />);
  fireEvent.change(screen.getByLabelText('Record or import audio'), {
    target: { files: [recording(2)] },
  });
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeNull());
  expect(await listPersonalVoices()).toHaveLength(0);
});
