// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import {
  isAnkiAllowed,
  isAbsOfflineAllowed,
  isCloudSyncAllowed,
  isTTSCacheAllowed,
  isNearbyPairingAllowed,
  isCustomTTSAllowed,
  isCustomTranslatorAllowed,
  isEmailInPlan,
  isTTSInPlan,
  isVoiceTierInPlan,
} from '@/utils/access';
import { ReadestVoiceProvider, fetchReadestVoicePreview } from '@/services/tts/providers/readest';

afterEach(() => vi.unstubAllEnvs());
it('opens device-side features without a subscription or account in the fork', () => {
  vi.stubEnv('NEXT_PUBLIC_BUILDING_HUB', 'true');
  for (const gate of [
    isAnkiAllowed,
    isAbsOfflineAllowed,
    isCloudSyncAllowed,
    isTTSCacheAllowed,
    isNearbyPairingAllowed,
  ])
    expect(gate('free', false)).toBe(true);
  expect(isCustomTTSAllowed(null)).toBe(true);
  expect(isCustomTranslatorAllowed(null)).toBe(true);
});
it('does not confer hosted email or voice entitlements', () => {
  vi.stubEnv('NEXT_PUBLIC_BUILDING_HUB', 'true');
  expect(isEmailInPlan('free', false)).toBe(false);
  expect(isTTSInPlan('free')).toBe(false);
  expect(isVoiceTierInPlan('pro', 'free')).toBe(false);
});
it('does not fetch or restore the hosted catalogue, even from saved data', async () => {
  vi.stubEnv('NEXT_PUBLIC_BUILDING_HUB', 'true');
  const provider = new ReadestVoiceProvider();
  expect(await provider.init()).toBe(false);
  expect(await provider.getAllVoices()).toEqual([]);
  await expect(
    fetchReadestVoicePreview(
      { text: 'Hello', voice: 'hosted', lang: 'en' },
      new AbortController().signal,
    ),
  ).rejects.toThrow('HOSTED_VOICE_UNAVAILABLE');
  await expect(
    provider.synthesize(
      { text: 'Hello', voice: 'hosted', lang: 'en', pitch: 1 },
      new AbortController().signal,
    ),
  ).rejects.toThrow('HOSTED_VOICE_UNAVAILABLE');
});
