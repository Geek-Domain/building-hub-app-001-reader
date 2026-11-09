import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from '@/hooks/useTranslation';
import { useKeyDownActions } from '@/hooks/useKeyDownActions';
import {
  decodeVoiceSource,
  deletePersonalVoice,
  listPersonalVoices,
  prepareVoiceExcerpt,
  savePersonalVoice,
  type PersonalVoice,
} from '@/services/tts/personalVoice';
import SubPageHeader from './SubPageHeader';
import { BoxedList, SettingsRow } from './primitives';

function LocalAudio({ audio, label }: { audio: Blob; label: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const value = URL.createObjectURL(audio);
    setUrl(value);
    return () => URL.revokeObjectURL(value);
  }, [audio]);
  // biome-ignore lint/a11y/useMediaCaption: user supplied recordings have no transcript.
  return <audio className='w-full' controls preload='none' src={url} aria-label={label} />;
}

const VoiceStudio: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const _ = useTranslation();
  const [voices, setVoices] = useState<PersonalVoice[]>([]);
  const [source, setSource] = useState<Blob | null>(null);
  const [decoded, setDecoded] = useState<AudioBuffer | null>(null);
  const [name, setName] = useState('');
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(10);
  const [prepared, setPrepared] = useState<ReturnType<typeof prepareVoiceExcerpt> | null>(null);
  const [excerpt, setExcerpt] = useState<Blob | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [deleting, setDeleting] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const active = useRef(true);
  const generation = useRef(0);
  const stopResources = () => {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  useEffect(() => {
    active.current = true;
    listPersonalVoices()
      .then((result) => {
        if (active.current) setVoices(result);
      })
      .catch(() => {
        if (active.current) setError(_('Local voice storage is unavailable.'));
      });
    return () => {
      active.current = false;
      generation.current++;
      recorder.current?.state === 'recording' && recorder.current.stop();
      stopResources();
    };
  }, []);
  useKeyDownActions({
    enabled: true,
    onCancel: () => {
      if (!busy && !recording) onBack();
    },
  });

  const load = async (blob: Blob) => {
    const request = ++generation.current;
    setBusy(true);
    setError('');
    setPrepared(null);
    setExcerpt(null);
    setSource(null);
    setDecoded(null);
    try {
      const audio = await decodeVoiceSource(blob);
      if (!active.current || request !== generation.current) return;
      setSource(blob);
      setDecoded(audio);
      setStart(0);
      setEnd(10);
    } catch {
      if (active.current)
        setError(
          _('Use a supported audio recording lasting 30 seconds to five minutes, under 64 MB.'),
        );
    } finally {
      if (active.current && request === generation.current) setBusy(false);
    }
  };
  const record = async () => {
    if (recording) {
      recorder.current?.stop();
      return;
    }
    setError('');
    setBusy(true);
    try {
      const microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active.current) {
        microphone.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = microphone;
      const capture = new MediaRecorder(microphone);
      recorder.current = capture;
      const chunks: Blob[] = [];
      capture.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      capture.onstop = () => {
        stopResources();
        if (active.current) {
          setRecording(false);
          void load(new Blob(chunks, { type: capture.mimeType }));
        }
      };
      capture.onerror = () => {
        stopResources();
        if (active.current) {
          setRecording(false);
          setError(_('Recording failed. You can import a recording instead.'));
        }
      };
      setElapsed(0);
      setRecording(true);
      capture.start();
      const began = Date.now();
      timer.current = setInterval(() => {
        const seconds = Math.floor((Date.now() - began) / 1000);
        setElapsed(seconds);
        if (seconds >= 299 && capture.state === 'recording') capture.stop();
      }, 250);
    } catch {
      stopResources();
      setError(
        _(
          'Microphone access is unavailable. Allow microphone permission or use Record or import audio.',
        ),
      );
    } finally {
      if (active.current) setBusy(false);
    }
  };
  const prepare = () => {
    if (!decoded) return;
    try {
      const result = prepareVoiceExcerpt(
        Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i)),
        decoded.sampleRate,
        start,
        end,
      );
      setPrepared(result);
      setExcerpt(new Blob([result.wav], { type: 'audio/wav' }));
      setError('');
    } catch {
      setPrepared(null);
      setExcerpt(null);
      setError(_('Select 5 to 15 seconds of clear speech within the recording. Avoid silence.'));
    }
  };
  const save = async () => {
    if (!source || !decoded || !prepared || !excerpt || !name.trim()) return;
    setBusy(true);
    setError('');
    try {
      const voice: PersonalVoice = {
        id: crypto.randomUUID(),
        name: name.trim(),
        createdAt: Date.now(),
        source,
        excerpt,
        duration: decoded.duration,
        start,
        end,
        rms: prepared.rms,
        clippedFraction: prepared.clippedFraction,
      };
      await savePersonalVoice(voice);
      setVoices(await listPersonalVoices());
      setSource(null);
      setDecoded(null);
      setPrepared(null);
      setExcerpt(null);
      setName('');
    } catch {
      setError(_('Could not save the voice. Check available device storage.'));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id: string) => {
    setBusy(true);
    setError('');
    try {
      await deletePersonalVoice(id);
      setVoices(await listPersonalVoices());
      setDeleting(null);
    } catch {
      setError(_('Could not delete the voice.'));
    } finally {
      setBusy(false);
    }
  };
  const exportExcerpt = (voice: PersonalVoice) => {
    const url = URL.createObjectURL(voice.excerpt);
    const link = document.createElement('a');
    link.href = url;
    link.download = `personal-voice-${voice.id}.wav`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className='my-4 w-full space-y-6'>
      <SubPageHeader
        parentLabel={_('TTS')}
        currentLabel={_('Voice Studio')}
        description={_(
          'Keep your recordings and prepared voice excerpts on this device. This feature does not upload recordings.',
        )}
        onBack={() => {
          if (!busy && !recording) onBack();
        }}
      />
      <div role='status' className='eink-bordered bg-base-200 rounded-lg p-4'>
        {_(
          'Personal voice narration needs a compatible offline engine and model. No cloning engine is installed in this build. Your saved recording is not yet a narration voice.',
        )}
      </div>
      {error && (
        <p role='alert' className='px-4'>
          {error}
        </p>
      )}
      <BoxedList title={_('Add your voice')}>
        <SettingsRow label={_('Voice name')}>
          <input
            className='input eink-bordered w-full'
            aria-label={_('Voice name')}
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </SettingsRow>
        <div className='space-y-3 p-4'>
          <p>
            {_(
              'Record 30 seconds to five minutes of your own voice, or a voice you have permission to use. Choose a quiet room and speak naturally.',
            )}
          </p>
          <button
            type='button'
            className='btn btn-contrast'
            disabled={busy}
            onClick={() => void record()}
          >
            {recording ? _('Stop recording') : _('Record here')}
          </button>
          {recording && (
            <p role='status'>
              {elapsed} / 300 {_('seconds')}
            </p>
          )}
          <label className='block space-y-2'>
            <span>{_('Record or import audio')}</span>
            <input
              type='file'
              accept='audio/*'
              capture='user'
              disabled={busy || recording}
              className='file-input eink-bordered w-full'
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void load(file);
              }}
            />
          </label>
          {busy && <p role='status'>{_('Processing audio…')}</p>}
        </div>
      </BoxedList>
      {source && decoded && (
        <BoxedList title={_('Prepare an excerpt')}>
          <div className='space-y-3 p-4'>
            <p>
              {Math.round(decoded.duration)}{' '}
              {_(
                'seconds. Listen, then choose 5 to 15 seconds of clean speech. The original is preserved.',
              )}
            </p>
            <LocalAudio audio={source} label={_('Original recording')} />
            <div className='grid grid-cols-2 gap-3'>
              {(
                [
                  ['Start (seconds)', start, setStart],
                  ['End (seconds)', end, setEnd],
                ] as const
              ).map(([label, value, setValue]) => (
                <label key={label}>
                  <span>{_(label)}</span>
                  <input
                    className='input eink-bordered w-full'
                    type='number'
                    min={0}
                    max={decoded.duration}
                    step={0.1}
                    value={value}
                    onChange={(event) => {
                      setValue(Number(event.target.value));
                      setPrepared(null);
                      setExcerpt(null);
                    }}
                  />
                </label>
              ))}
            </div>
            <button
              type='button'
              className='btn eink-bordered'
              disabled={busy || recording}
              onClick={prepare}
            >
              {_('Prepare excerpt')}
            </button>
            {excerpt && <LocalAudio audio={excerpt} label={_('Prepared voice excerpt')} />}
            {!!prepared && prepared.clippedFraction > 0.01 && (
              <p>{_('This excerpt may be distorted. Choose a quieter section or record again.')}</p>
            )}
            <button
              type='button'
              className='btn btn-contrast'
              disabled={busy || recording || !prepared || !name.trim()}
              onClick={() => void save()}
            >
              {_('Save voice recording')}
            </button>
          </div>
        </BoxedList>
      )}
      <BoxedList title={_('Your saved recordings')}>
        {voices.length === 0 && <p className='p-4'>{_('No saved recordings yet.')}</p>}
        {voices.map((voice) => (
          <div key={voice.id} className='border-base-200 space-y-3 border-b p-4'>
            <h3 className='font-semibold'>{voice.name}</h3>
            <p>
              {_('Prepared excerpt. Narration unavailable until an offline engine is connected.')}
            </p>
            <LocalAudio audio={voice.excerpt} label={_('Saved voice excerpt')} />
            <details>
              <summary>{_('Original recording')}</summary>
              <LocalAudio audio={voice.source} label={_('Original recording')} />
            </details>
            <button
              type='button'
              className='btn eink-bordered'
              onClick={() => exportExcerpt(voice)}
            >
              {_('Export WAV excerpt')}
            </button>
            {deleting === voice.id ? (
              <div className='space-y-2'>
                <p>
                  {_(
                    'Delete this recording and its excerpt from this device? This cannot be undone.',
                  )}
                </p>
                <button
                  type='button'
                  disabled={busy}
                  className='btn btn-contrast'
                  onClick={() => void remove(voice.id)}
                >
                  {_('Confirm deletion')}
                </button>
                <button
                  type='button'
                  className='btn eink-bordered'
                  onClick={() => setDeleting(null)}
                >
                  {_('Cancel')}
                </button>
              </div>
            ) : (
              <button
                type='button'
                className='btn eink-bordered ms-2'
                onClick={() => setDeleting(voice.id)}
              >
                {_('Delete')}
              </button>
            )}
          </div>
        ))}
      </BoxedList>
    </div>
  );
};
export default VoiceStudio;
