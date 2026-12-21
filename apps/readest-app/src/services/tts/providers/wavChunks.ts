import { SpeechSynthesisFatalError, type SpeechSynthesisResult } from './types';

export const NATIVE_TEXT_LIMIT = 320;

export function decodeNativeWavBase64(base64: string): SpeechSynthesisResult {
  const audio = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  if (audio.length < 44 || String.fromCharCode(...audio.subarray(0, 4)) !== 'RIFF') {
    throw new Error('INVALID_GENERATED_AUDIO');
  }
  return { audio: audio.buffer, boundaries: [] };
}

/** Synthesizes long text in bounded chunks and stitches canonical 44-byte PCM WAV headers. */
export async function synthesizeBoundedWavChunks(
  text: string,
  signal: AbortSignal,
  lifecycle: AbortSignal,
  synthesizeChunk: (chunkText: string) => Promise<SpeechSynthesisResult>,
): Promise<SpeechSynthesisResult> {
  if (text.length <= NATIVE_TEXT_LIMIT) return synthesizeChunk(text);
  const parts: Uint8Array[] = [];
  let offset = 0;
  let totalBytes = 44;
  while (offset < text.length) {
    if (signal.aborted || lifecycle.aborted) throw new DOMException('Aborted', 'AbortError');
    let end = Math.min(offset + NATIVE_TEXT_LIMIT, text.length);
    if (end < text.length) {
      const space = text.lastIndexOf(' ', end - 1);
      if (space > offset) end = space + 1;
      else if (/[\uD800-\uDBFF]/.test(text[end - 1]!)) end--;
    }
    const chunk = text.slice(offset, end);
    offset = end;
    if (!chunk.trim()) continue;
    const result = await synthesizeChunk(chunk);
    if (lifecycle.aborted) throw new DOMException('Aborted', 'AbortError');
    const bytes = new Uint8Array(result.audio);
    // Native PersonalVoiceWav.encode returns canonical 44-byte PCM WAVs.
    if (
      String.fromCharCode(...bytes.subarray(8, 16)) !== 'WAVEfmt ' ||
      String.fromCharCode(...bytes.subarray(36, 40)) !== 'data' ||
      (parts[0] && bytes.subarray(20, 36).some((value, index) => value !== parts[0]![20 + index]))
    ) {
      throw new SpeechSynthesisFatalError('INCOMPATIBLE_GENERATED_AUDIO');
    }
    parts.push(bytes);
    totalBytes += bytes.length - 44;
  }
  if (!parts.length) throw new SpeechSynthesisFatalError('EMPTY_TEXT');
  const audio = new Uint8Array(totalBytes);
  audio.set(parts[0]!.subarray(0, 44));
  let audioOffset = 44;
  for (const part of parts) {
    audio.set(part.subarray(44), audioOffset);
    audioOffset += part.length - 44;
  }
  const header = new DataView(audio.buffer);
  header.setUint32(4, totalBytes - 8, true);
  header.setUint32(40, totalBytes - 44, true);
  return { audio: audio.buffer, boundaries: [] };
}
