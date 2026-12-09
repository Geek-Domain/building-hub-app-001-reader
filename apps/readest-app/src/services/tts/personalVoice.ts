// Voice recordings stay in a dedicated local database. Never add this database
// to settings, replica sync, telemetry or book exports.
export const MAX_VOICE_BYTES = 64 * 1024 * 1024;
export interface PersonalVoice {
  id: string;
  name: string;
  createdAt: number;
  source: Blob;
  excerpt: Blob;
  duration: number;
  start: number;
  end: number;
  rms: number;
  clippedFraction: number;
}

export function validateVoiceSource(duration: number, bytes: number): void {
  if (!Number.isFinite(duration) || duration < 10 || duration > 300)
    throw new Error('VOICE_DURATION_10_300');
  if (bytes <= 0 || bytes > MAX_VOICE_BYTES) throw new Error('VOICE_FILE_TOO_LARGE');
}

// Pocket TTS reference preparation: manually selected 5–15 seconds, 24 kHz
// mono PCM. Keep the full original separately. Do not alter cadence or pitch.
export function prepareVoiceExcerpt(
  channels: Float32Array[],
  sampleRate: number,
  start: number,
  end: number,
) {
  const sourceLength = channels[0]?.length ?? 0;
  if (
    !channels.length ||
    !Number.isFinite(sampleRate) ||
    sampleRate <= 0 ||
    channels.some((channel) => channel.length !== sourceLength) ||
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    end > sourceLength / sampleRate ||
    end - start < 5 ||
    end - start > 15
  )
    throw new Error('INVALID_EXCERPT');
  const rate = 24000;
  const count = Math.floor((end - start) * rate);
  const wav = new ArrayBuffer(44 + count * 2);
  const view = new DataView(wav);
  const ascii = (at: number, text: string) =>
    [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + count * 2, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, 'data');
  view.setUint32(40, count * 2, true);
  let energy = 0;
  let clipped = 0;
  for (let i = 0; i < count; i++) {
    // Average source samples in each output bin to reduce downsampling aliasing.
    const from = Math.floor((start + i / rate) * sampleRate);
    const to = Math.min(
      sourceLength,
      Math.max(from + 1, Math.floor((start + (i + 1) / rate) * sampleRate)),
    );
    let value = 0;
    for (const channel of channels) for (let at = from; at < to; at++) value += channel[at]!;
    value /= channels.length * (to - from);
    if (!Number.isFinite(value)) throw new Error('INVALID_AUDIO');
    energy += value * value;
    if (Math.abs(value) >= 0.99) clipped++;
    const pcm = Math.max(-1, Math.min(1, value));
    view.setInt16(44 + i * 2, Math.round(pcm * (pcm < 0 ? 32768 : 32767)), true);
  }
  const rms = Math.sqrt(energy / count);
  if (rms < 0.001) throw new Error('NO_SPEECH');
  return { wav, rms, clippedFraction: clipped / count };
}

export async function decodeVoiceSource(source: Blob): Promise<AudioBuffer> {
  if (source.size <= 0 || source.size > MAX_VOICE_BYTES) throw new Error('VOICE_FILE_TOO_LARGE');
  const context = new AudioContext();
  try {
    const audio = await context.decodeAudioData(await source.arrayBuffer());
    validateVoiceSource(audio.duration, source.size);
    return audio;
  } finally {
    await context.close();
  }
}

async function withVoiceStore<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('building-hub-private-voices', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('voices', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('VOICE_STORAGE_BLOCKED'));
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction('voices', mode);
      const request = work(transaction.objectStore('voices'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error ?? new Error('VOICE_STORAGE_FAILED'));
    });
  } finally {
    db.close();
  }
}

export const listPersonalVoices = () =>
  withVoiceStore<PersonalVoice[]>('readonly', (store) => store.getAll());
export async function savePersonalVoice(voice: PersonalVoice): Promise<void> {
  validateVoiceSource(voice.duration, voice.source.size);
  if (!voice.name.trim()) throw new Error('VOICE_NAME_REQUIRED');
  await withVoiceStore('readwrite', (store) => store.put({ ...voice, name: voice.name.trim() }));
}
export async function deletePersonalVoice(id: string): Promise<void> {
  await withVoiceStore('readwrite', (store) => store.delete(id));
}
