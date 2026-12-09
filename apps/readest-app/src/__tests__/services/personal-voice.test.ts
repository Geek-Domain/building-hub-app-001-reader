// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { validateVoiceSource, prepareVoiceExcerpt } from '@/services/tts/personalVoice';

describe('personal voice input and PCM preparation', () => {
  it('accepts 10, 30, 60 and 300 seconds and rejects other durations', () => {
    for (const duration of [10, 30, 60, 300])
      expect(() => validateVoiceSource(duration, 100)).not.toThrow();
    for (const duration of [0, 9.99, 300.01, NaN, Infinity])
      expect(() => validateVoiceSource(duration, 100)).toThrow();
    expect(() => validateVoiceSource(60, 65 * 1024 * 1024)).toThrow();
  });
  it('mixes stereo and exports only the selected window as 24 kHz mono PCM WAV', () => {
    const result = prepareVoiceExcerpt(
      [new Float32Array(48000 * 30).fill(0.5), new Float32Array(48000 * 30).fill(-0.25)],
      48000,
      2,
      12,
    );
    const wav = new DataView(result.wav);
    expect(wav.getUint32(24, true)).toBe(24000);
    expect(wav.getUint16(22, true)).toBe(1);
    expect(wav.getUint16(34, true)).toBe(16);
    expect(wav.byteLength).toBe(44 + 10 * 24000 * 2);
    expect(wav.getInt16(44, true)).toBe(4096);
    expect(result.rms).toBeCloseTo(0.125);
  });
  it('rejects silence, invalid samples and windows outside the source or engine range', () => {
    const source = new Float32Array(24000 * 30).fill(0.2);
    for (const [start, end] of [
      [-1, 10],
      [25, 35],
      [10, 9],
      [0, 20],
      [0, 4],
    ])
      expect(() => prepareVoiceExcerpt([source], 24000, start!, end!)).toThrow();
    expect(() => prepareVoiceExcerpt([new Float32Array(24000 * 30)], 24000, 0, 10)).toThrow(
      'NO_SPEECH',
    );
    source[0] = NaN;
    expect(() => prepareVoiceExcerpt([source], 24000, 0, 10)).toThrow('INVALID_AUDIO');
  });
});
