'use client';

import { useEffect, useState } from 'react';
import Dialog from '@/components/Dialog';
import { BoxedList, SettingsRow } from '@/components/settings/primitives';
import { useEnv } from '@/context/EnvContext';
import { useTranslation } from '@/hooks/useTranslation';
import { getKokoroVoiceStatus } from '@/services/tts/providers/kokoro';
import { getPersonalVoiceStatus } from '@/services/tts/providers/personal';
import { getSupertonicVoiceStatus } from '@/services/tts/providers/supertonic';

async function probe<T>(read: () => Promise<T>): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      read(),
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), 5000);
      }),
    ]);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

// Reduce native replies to fixed categories before storing or exporting anything.
async function checkHealth() {
  const [outputs, storage, kokoro, supertonic, pocket] = await Promise.all([
    probe(
      async () =>
        (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput')
          .length,
    ),
    probe(async () => {
      const { usage, quota } = await navigator.storage.estimate();
      if (
        usage == null ||
        quota == null ||
        !Number.isFinite(usage) ||
        !Number.isFinite(quota) ||
        usage < 0 ||
        quota <= 0
      )
        return;
      return Math.round(usage / 1024 ** 2) + ' MiB / ' + Math.round(quota / 1024 ** 2) + ' MiB';
    }),
    probe(getKokoroVoiceStatus),
    probe(getSupertonicVoiceStatus),
    probe(getPersonalVoiceStatus),
  ]);
  const installed = (result?: { supported: boolean; installed: boolean }) =>
    !result?.supported ? 'Unavailable' : result.installed ? 'Installed' : 'Not installed';
  return {
    'Audio outputs':
      outputs === undefined ? 'Unavailable' : outputs ? String(outputs) : 'Not listed',
    'Web storage used / limit': storage ?? 'Unavailable',
    Kokoro: installed(kokoro),
    Supertonic: installed(supertonic),
    'Pocket TTS':
      pocket?.supported && pocket.installed && !pocket.profiles?.some((p) => p.ready)
        ? 'Needs a voice sample'
        : installed(pocket),
  };
}

export default function BetaHealth({ onClose }: { onClose: () => void }) {
  const { appService } = useEnv();
  const _ = useTranslation();
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<Awaited<ReturnType<typeof checkHealth>>>();
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [tone, setTone] = useState('');

  useEffect(() => {
    let active = true;
    void checkHealth().then((data) => {
      if (active) setResult(data);
    });
    return () => {
      active = false;
    };
  }, [attempt]);

  const exportReport = async () => {
    if (!result || !appService) return;
    const text = [
      'βeta Health Check',
      ...Object.entries(result).map(([label, value]) => label + ': ' + value),
    ].join('\n');
    setSaving(true);
    setMessage('');
    try {
      const saved = await appService.saveFile('beta-health.txt', text, { mimeType: 'text/plain' });
      setMessage(saved ? _('Report exported.') : _('Report was not saved.'));
    } catch {
      setMessage(_('Report was not saved.'));
    } finally {
      setSaving(false);
    }
  };

  const testSound = async () => {
    let context: AudioContext | undefined;
    try {
      context = new AudioContext();
      await context.resume();
      const wave = context.createOscillator();
      const volume = context.createGain();
      const now = context.currentTime;
      volume.gain.setValueAtTime(0, now);
      volume.gain.linearRampToValueAtTime(0.06, now + 0.02);
      volume.gain.linearRampToValueAtTime(0, now + 0.45);
      wave.connect(volume).connect(context.destination);
      const audio = context;
      wave.onended = () => void audio.close();
      wave.start(now);
      wave.stop(now + 0.5);
      setTone(_('No sound? Check media volume and Bluetooth output, then try again.'));
    } catch {
      void context?.close();
      setTone(_('Could not play the tone. Try a voice preview in Voice Studio.'));
    }
  };

  return (
    <Dialog isOpen title={_('βeta Health Check')} onClose={onClose}>
      <div className='space-y-4 px-4 pb-6 text-sm'>
        <p>
          {_(
            'Checks run on this device. The report contains only the results below. No books, recordings or device names are included.',
          )}
        </p>
        {result ? (
          <>
            <BoxedList title={_('Local checks')}>
              {Object.entries(result).map(([label, value]) => (
                <SettingsRow asLabel={false} key={label} label={_(label)}>
                  <span className='max-w-[50%] text-end font-medium'>{_(value)}</span>
                </SettingsRow>
              ))}
            </BoxedList>
            <p>
              {_(
                'Android can hide audio outputs. Play a short tone to check the current speaker or headphones.',
              )}
            </p>
            <button type='button' className='btn btn-outline' onClick={testSound}>
              {_('Play test tone')}
            </button>
            <p role='status'>{tone}</p>
            <p>
              {_(
                'Web storage is an estimate. Check free space in your phone settings before downloading voices.',
              )}
            </p>
            <p>
              {_(
                'Open Voice Studio to install a model or prepare a Pocket voice sample. Preview a voice there to check speech playback.',
              )}
            </p>
          </>
        ) : (
          <p role='status'>{_('Checking...')}</p>
        )}
        <div className='flex flex-wrap gap-2'>
          <button
            type='button'
            className='btn'
            disabled={!result || saving}
            onClick={() => {
              setMessage('');
              setTone('');
              setResult(undefined);
              retry((n) => n + 1);
            }}
          >
            {_('Check again')}
          </button>
          <button
            type='button'
            className='btn btn-primary'
            disabled={!result || saving || !appService}
            onClick={exportReport}
          >
            {_('Export report')}
          </button>
        </div>
        <p role='status'>{message}</p>
      </div>
    </Dialog>
  );
}
