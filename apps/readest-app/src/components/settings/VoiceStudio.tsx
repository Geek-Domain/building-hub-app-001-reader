import {
  getPersonalVoiceStatus,
  personalVoiceCommand,
  savePersonalNarrationReference,
  personalVoiceId,
  PersonalSpeechProvider,
  type PersonalVoiceStatus,
} from '@/services/tts/providers/personal';
import {
  getKokoroVoiceStatus,
  getVoiceInstallProgress,
  installKokoroModel,
  KOKORO_VOICES,
  type KokoroVoiceStatus,
  type VoiceInstallProgress,
} from '@/services/tts/providers/kokoro';
import {
  getSupertonicVoiceStatus,
  installSupertonicModel,
  SUPERTONIC_VOICES,
  type SupertonicVoiceStatus,
} from '@/services/tts/providers/supertonic';
import { createVoiceRequestId } from '@/services/tts/providers/requestId';
import { CUSTOM_TTS_PROVIDER_ID } from '@/services/tts/providers/openaiCompatible';
import { TTSUtils } from '@/services/tts/TTSUtils';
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

function formatInstallLabel(progress: VoiceInstallProgress | null, fallbackMb: number): string {
  if (!progress || !progress.active) return `Starting download (${fallbackMb} MB)…`;
  if (progress.phase === 'extracting') return 'Extracting model files…';
  if (progress.phase === 'verifying') return 'Verifying model checksums…';
  const total = progress.totalBytes > 0 ? progress.totalBytes : fallbackMb * 1024 * 1024;
  const downloadedMb = Math.floor(progress.bytes / (1024 * 1024));
  const totalMb = Math.max(1, Math.round(total / (1024 * 1024)));
  const pct = Math.min(100, Math.floor((progress.bytes * 100) / total));
  return `Downloading… ${downloadedMb} / ${totalMb} MB (${pct}%)`;
}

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
  const [native, setNative] = useState<PersonalVoiceStatus | null>(null);
  const [kokoro, setKokoro] = useState<KokoroVoiceStatus | null>(null);
  const [kokoroVoiceId, setKokoroVoiceId] = useState<string>(KOKORO_VOICES[0]!.id);
  const [kokoroSelected, setKokoroSelected] = useState<string | null>(null);
  const [supertonic, setSupertonic] = useState<SupertonicVoiceStatus | null>(null);
  const [supertonicVoiceId, setSupertonicVoiceId] = useState<string>(SUPERTONIC_VOICES[0]!.id);
  const [supertonicSelected, setSupertonicSelected] = useState<string | null>(null);
  const [installingTarget, setInstallingTarget] = useState<
    'pocket' | 'kokoro' | 'supertonic' | null
  >(null);
  const [installProgress, setInstallProgress] = useState<VoiceInstallProgress | null>(null);
  const [generated, setGenerated] = useState<{ id: string; audio: Blob } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const nativeRecording = useRef(false);
  const voiceNameInput = useRef<HTMLInputElement | null>(null);
  const nativeJob = useRef<string | null>(null);
  const nativeAbort = useRef<AbortController | null>(null);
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
    void getPersonalVoiceStatus().then((status) => {
      if (active.current) setNative(status);
    });
    void getKokoroVoiceStatus().then((status) => {
      if (active.current) setKokoro(status);
    });
    void getSupertonicVoiceStatus().then((status) => {
      if (active.current) setSupertonic(status);
    });
    listPersonalVoices()
      .then((result) => {
        if (active.current) setVoices(result);
      })
      .catch(() => {
        if (active.current) setError(_('Local voice storage is unavailable.'));
      });
    return () => {
      active.current = false;
      nativeAbort.current?.abort();
      if (nativeJob.current)
        void personalVoiceCommand({ action: 'cancel', requestId: nativeJob.current }).catch(
          () => {},
        );
      if (nativeRecording.current)
        void personalVoiceCommand({ action: 'record_cancel' }).catch(() => {});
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
      const defaultEnd = Math.min(15, Math.max(5, Math.floor(audio.duration * 10) / 10));
      setSource(blob);
      setDecoded(audio);
      setStart(0);
      setEnd(defaultEnd);
      setName((prev) => (prev.trim() ? prev : 'My Voice'));
      try {
        const result = prepareVoiceExcerpt(
          Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i)),
          audio.sampleRate,
          0,
          defaultEnd,
        );
        setPrepared(result);
        setExcerpt(new Blob([result.wav], { type: 'audio/wav' }));
      } catch {
        // Leave manual trim open if the opening segment needs adjustment.
      }
    } catch {
      if (active.current)
        setError(
          _('Use a supported audio recording lasting 10 seconds to five minutes, under 64 MB.'),
        );
    } finally {
      if (active.current && request === generation.current) setBusy(false);
    }
  };
  const record = async () => {
    if (recording && nativeRecording.current) {
      setBusy(true);
      try {
        const result = await personalVoiceCommand<{ audio: string; mime: string }>({
          action: 'record_stop',
        });
        nativeRecording.current = false;
        setRecording(false);
        stopResources();
        const bytes = Uint8Array.from(atob(result.audio), (c) => c.charCodeAt(0));
        await load(new Blob([bytes], { type: result.mime }));
      } catch {
        setError(_('Recording failed. You can import a recording instead.'));
      } finally {
        nativeRecording.current = false;
        setRecording(false);
        stopResources();
        setBusy(false);
      }
      return;
    }
    if (recording) {
      recorder.current?.stop();
      return;
    }
    setError('');
    setBusy(true);
    try {
      if (native?.supported) {
        await personalVoiceCommand({ action: 'record_start' });
        if (!active.current) {
          await personalVoiceCommand({ action: 'record_cancel' });
          return;
        }
        nativeRecording.current = true;
        setElapsed(0);
        setRecording(true);
        const began = Date.now();
        timer.current = setInterval(() => {
          const seconds = Math.floor((Date.now() - began) / 1000);
          setElapsed(seconds);
          if (seconds >= 299 && nativeRecording.current) {
            nativeRecording.current = false;
            stopResources();
            void personalVoiceCommand<{ audio: string; mime: string }>({ action: 'record_stop' })
              .then((result) => {
                if (active.current) {
                  setRecording(false);
                  void load(
                    new Blob([Uint8Array.from(atob(result.audio), (c) => c.charCodeAt(0))], {
                      type: result.mime,
                    }),
                  );
                }
              })
              .catch(() => {
                if (active.current) {
                  setRecording(false);
                  setError(_('Recording failed. You can import a recording instead.'));
                }
              });
          }
        }, 250);
        return;
      }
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
        id: createVoiceRequestId(),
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
  const runModelInstall = async (
    target: 'pocket' | 'kokoro' | 'supertonic',
    task: (requestId: string) => Promise<void>,
    refresh: () => Promise<void>,
    failureText: string,
  ) => {
    setBusy(true);
    setInstallingTarget(target);
    setInstallProgress(null);
    setError('');
    const poll = setInterval(() => {
      void getVoiceInstallProgress().then((progress) => {
        if (active.current && progress) setInstallProgress(progress);
      });
    }, 500);
    try {
      const requestId = createVoiceRequestId();
      nativeJob.current = requestId;
      await task(requestId);
      if (active.current) await refresh();
    } catch (err) {
      if (active.current) {
        const detail = err instanceof Error ? err.message : String(err || '');
        setError(detail ? `${failureText} (${detail})` : failureText);
      }
    } finally {
      clearInterval(poll);
      nativeJob.current = null;
      if (active.current) {
        setInstallingTarget(null);
        setInstallProgress(null);
        setBusy(false);
      }
    }
  };
  const installModel = () =>
    runModelInstall(
      'pocket',
      (requestId) => personalVoiceCommand({ action: 'install', requestId }),
      async () => setNative(await getPersonalVoiceStatus()),
      _(
        'Model installation failed or was cancelled. Check storage and your connection, then try again.',
      ),
    );
  const installKokoro = () =>
    runModelInstall(
      'kokoro',
      (requestId) => installKokoroModel(requestId),
      async () => setKokoro(await getKokoroVoiceStatus()),
      _(
        'Kokoro voice pack installation failed or was cancelled. Check storage and your connection, then try again.',
      ),
    );
  const selectKokoroVoice = (voiceId: string) => {
    if (!kokoro?.installed) return;
    TTSUtils.setDefaultVoice(CUSTOM_TTS_PROVIDER_ID, 'en', voiceId);
    setKokoroSelected(voiceId);
  };
  const installSupertonic = () =>
    runModelInstall(
      'supertonic',
      (requestId) => installSupertonicModel(requestId),
      async () => setSupertonic(await getSupertonicVoiceStatus()),
      _(
        'Supertonic fast voice pack installation failed or was cancelled. Check storage and your connection, then try again.',
      ),
    );
  const selectSupertonicVoice = (voiceId: string) => {
    if (!supertonic?.installed) return;
    TTSUtils.setDefaultVoice(CUSTOM_TTS_PROVIDER_ID, 'en', voiceId);
    setSupertonicSelected(voiceId);
  };
  const prepareNarration = async (voice: PersonalVoice) => {
    setBusy(true);
    setError('');
    const abort = new AbortController();
    nativeAbort.current = abort;
    try {
      await savePersonalNarrationReference(voice.id, voice.name, voice.excerpt);
      const status = await getPersonalVoiceStatus();
      const profile = status.profiles.find((p) => p.id === voice.id);
      if (!profile) throw new Error('PROFILE_NOT_FOUND');
      const result = await new PersonalSpeechProvider().synthesize(
        {
          lang: 'en',
          voice: personalVoiceId(profile),
          pitch: 1,
          text: 'This is an offline preview of my personal narration voice.',
        },
        abort.signal,
      );
      if (active.current) {
        setGenerated({ id: voice.id, audio: new Blob([result.audio], { type: 'audio/wav' }) });
        setNative(await getPersonalVoiceStatus());
      }
    } catch {
      if (active.current)
        setError(
          _(
            'The voice preview could not be generated. Check that the model is installed and the recording contains clear English speech.',
          ),
        );
    } finally {
      nativeAbort.current = null;
      if (active.current) setBusy(false);
    }
  };
  const selectNarration = (id: string) => {
    const profile = native?.profiles.find((p) => p.id === id && p.ready);
    if (!profile) return;
    TTSUtils.setDefaultVoice(CUSTOM_TTS_PROVIDER_ID, 'en', personalVoiceId(profile));
    setSelected(id);
  };
  const remove = async (id: string) => {
    setBusy(true);
    setError('');
    try {
      if (native?.supported) await personalVoiceCommand({ action: 'delete', id });
      await deletePersonalVoice(id);
      if (generated?.id === id) setGenerated(null);
      if (selected === id) setSelected(null);
      setNative(await getPersonalVoiceStatus());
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
      {error && (
        <p role='alert' className='bg-error/10 text-error rounded-lg p-3 text-sm'>
          {error}
        </p>
      )}
      {busy && (nativeJob.current || nativeAbort.current) && (
        <button
          type='button'
          className='btn eink-bordered'
          onClick={() => {
            nativeAbort.current?.abort();
            if (nativeJob.current)
              void personalVoiceCommand({ action: 'cancel', requestId: nativeJob.current }).catch(
                () => {},
              );
          }}
        >
          {_('Cancel current operation')}
        </button>
      )}
      <div role='status' className='eink-bordered bg-base-200 space-y-3 rounded-lg p-4'>
        <p>
          {native?.installed
            ? _(
                'Pocket TTS is installed. It does not include preset voices. Record or import audio below, prepare and save an excerpt, then generate a narration preview. Your voice appears in Personal voices (offline) after the preview succeeds.',
              )
            : native?.supported
              ? _(
                  'Install the free offline English voice model to turn your prepared recording into a narration voice. Recordings stay on this device.',
                )
              : _(
                  'Offline personal narration requires the Android ARM64 build on Android 8 or newer. Recording preparation is available here.',
                )}
        </p>
        {native?.installed && (
          <button
            type='button'
            className='btn btn-contrast'
            disabled={busy || recording}
            onClick={() => voiceNameInput.current?.focus()}
          >
            {_('Add your voice')}
          </button>
        )}
        {native?.supported && (
          <button
            type='button'
            className='btn btn-contrast'
            disabled={busy || recording}
            onClick={() => void installModel()}
          >
            {installingTarget === 'pocket'
              ? formatInstallLabel(installProgress, 94)
              : native.installed
                ? _('Verify or repair offline voice model')
                : _('Install offline voice model (94 MB)')}
          </button>
        )}
        {native?.supported && (
          <p>
            {_(
              'Pocket TTS by Kyutai, model CC BY 4.0. Sherpa ONNX runtime, Apache 2.0. Your own or authorised recordings only.',
            )}
          </p>
        )}
      </div>
      {supertonic?.supported && (
        <div role='status' className='eink-bordered bg-base-200 space-y-3 rounded-lg p-4'>
          <p>
            {supertonic.installed
              ? _(
                  'Supertonic fast offline English voices (10 voices) are installed on this device for seamless live reading.',
                )
              : _(
                  'Install the free Supertonic fast offline voice pack (10 voices) for seamless live sentence-to-sentence reading on phone CPU.',
                )}
          </p>
          <button
            type='button'
            className='btn btn-contrast'
            disabled={busy || recording}
            onClick={() => void installSupertonic()}
          >
            {installingTarget === 'supertonic'
              ? formatInstallLabel(installProgress, 81)
              : supertonic.installed
                ? _('Verify or repair Supertonic voices')
                : _('Install Supertonic Fast Voices (81 MB)')}
          </button>
          {supertonic.installed && (
            <div className='space-y-2 pt-1'>
              <label className='block space-y-1'>
                <span>{_('Choose a Supertonic narrator')}</span>
                <select
                  className='select eink-bordered w-full'
                  aria-label={_('Choose a Supertonic narrator')}
                  disabled={busy || recording}
                  value={supertonicVoiceId}
                  onChange={(e) => {
                    setSupertonicVoiceId(e.target.value);
                    setSupertonicSelected(null);
                  }}
                >
                  {SUPERTONIC_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {`${v.name} (${v.lang})`}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type='button'
                className='btn eink-bordered'
                disabled={busy || recording}
                onClick={() => selectSupertonicVoice(supertonicVoiceId)}
              >
                {supertonicSelected === supertonicVoiceId
                  ? _('Selected Supertonic voice for English narration')
                  : _('Use Supertonic voice for English narration')}
              </button>
            </div>
          )}
          <p>
            {_(
              'Supertonic INT8 (MIT). Runs ~5-10x faster than Kokoro on phone CPU with zero skipped names.',
            )}
          </p>
        </div>
      )}
      {kokoro?.supported && (
        <div role='status' className='eink-bordered bg-base-200 space-y-3 rounded-lg p-4'>
          <p>
            {kokoro.installed
              ? _(
                  'Kokoro-82M expressive offline English voices (27 US/UK voices) are installed on this device.',
                )
              : _(
                  'Install the free Kokoro-82M expressive English voice pack (27 natural US and British narrators) to listen completely offline on this device.',
                )}
          </p>
          <button
            type='button'
            className='btn btn-contrast'
            disabled={busy || recording}
            onClick={() => void installKokoro()}
          >
            {installingTarget === 'kokoro'
              ? formatInstallLabel(installProgress, 126)
              : kokoro.installed
                ? _('Verify or repair Kokoro voices')
                : _('Install Kokoro Expressive Voices (126 MB)')}
          </button>
          {kokoro.installed && (
            <div className='space-y-2 pt-1'>
              <label className='block space-y-1'>
                <span>{_('Choose a Kokoro narrator')}</span>
                <select
                  className='select eink-bordered w-full'
                  aria-label={_('Choose a Kokoro narrator')}
                  disabled={busy || recording}
                  value={kokoroVoiceId}
                  onChange={(e) => {
                    setKokoroVoiceId(e.target.value);
                    setKokoroSelected(null);
                  }}
                >
                  {KOKORO_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {`${v.name} (${v.lang}${v.gender ? `, ${v.gender}` : ''})`}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type='button'
                className='btn eink-bordered'
                disabled={busy || recording}
                onClick={() => selectKokoroVoice(kokoroVoiceId)}
              >
                {kokoroSelected === kokoroVoiceId
                  ? _('Selected Kokoro voice for English narration')
                  : _('Use Kokoro voice for English narration')}
              </button>
            </div>
          )}
          <p>{_('Kokoro-82M by hexgrad, Apache 2.0. Runs offline via Sherpa ONNX.')}</p>
        </div>
      )}
      <BoxedList title={_('Add your voice')}>
        <SettingsRow label={_('Voice name')}>
          <input
            className='input eink-bordered w-full'
            aria-label={_('Voice name')}
            ref={voiceNameInput}
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </SettingsRow>
        <div className='space-y-3 p-4'>
          <p>
            {_(
              'Record 10 seconds to five minutes of your own voice, or a voice you have permission to use. Choose a quiet room and speak naturally.',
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
              {native?.profiles.some((p) => p.id === voice.id && p.ready)
                ? _(
                    'Your offline narration voice is ready to select. Listen to its generated preview first.',
                  )
                : _(
                    'Prepared reference recording. Generate a narration preview after installing the offline model.',
                  )}
            </p>
            {native?.installed && (
              <div className='space-y-2'>
                <button
                  type='button'
                  className='btn eink-bordered'
                  disabled={busy || recording}
                  onClick={() => void prepareNarration(voice)}
                >
                  {_('Generate narration preview')}
                </button>
                {generated?.id === voice.id && (
                  <LocalAudio audio={generated.audio} label={_('Generated narration preview')} />
                )}
                {native.profiles.some((p) => p.id === voice.id && p.ready) && (
                  <button
                    type='button'
                    className='btn btn-contrast ms-2'
                    disabled={busy || recording}
                    onClick={() => selectNarration(voice.id)}
                  >
                    {selected === voice.id
                      ? _('Selected for English narration')
                      : _('Use for English narration')}
                  </button>
                )}
              </div>
            )}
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
