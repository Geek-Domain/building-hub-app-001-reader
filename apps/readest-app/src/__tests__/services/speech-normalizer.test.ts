// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { normalizeForSpeech, normalizeSSMLForSpeech } from '@/services/tts/speechNormalizer';

describe('speechNormalizer', () => {
  it('converts year, decade, time, and calendar ranges cleanly', () => {
    expect(normalizeForSpeech('Between 2000-2007 growth accelerated.')).toBe(
      'Between 2000 to 2007 growth accelerated.',
    );
    expect(normalizeForSpeech('The 2000–2007 era transformed policy.')).toBe(
      'The 2000 to 2007 era transformed policy.',
    );
    expect(normalizeForSpeech('From 1999-04 and 1980s-1990s.')).toBe(
      'From 1999 to 2004 and 1980s to 1990s.',
    );
    expect(normalizeForSpeech('Meetings run Jan-Mar and Mon-Fri.')).toBe(
      'Meetings run January to March and Monday to Friday.',
    );
    expect(normalizeForSpeech('Office hours 9:00-17:00 or 8am-5pm.')).toBe(
      'Office hours 9:00 to 17:00 or 8am to 5pm.',
    );
  });

  it('converts page, percentage, and currency ranges while preserving negative numbers', () => {
    expect(normalizeForSpeech('See pp. 12-45 and p. 4-9.')).toBe(
      'See pages 12 to 45 and page 4 to 9.',
    );
    expect(normalizeForSpeech('Chapters 1-3 grew 10-15% annually.')).toBe(
      'Chapters 1 to 3 grew 10 to 15 percent annually.',
    );
    expect(normalizeForSpeech('Costs ranged $50-$100 and ₦5,000-₦10,000.')).toBe(
      'Costs ranged 50 to 100 dollars and 5,000 to 10,000 naira.',
    );
    expect(normalizeForSpeech('Debt dropped by $1.5B or $200M.')).toBe(
      'Debt dropped by 1.5 billion dollars or 200 million dollars.',
    );
    expect(normalizeForSpeech('Temperatures hit -5°C and x = -4.5.')).toBe(
      'Temperatures hit -5°C and x = -4.5.',
    );
  });

  it('expands abbreviations, scoped Roman numerals, and strips bare URLs', () => {
    expect(
      normalizeForSpeech('Reforms, e.g. debt relief, i.e. Paris Club, see Fig. 2, Vol. 3, et al.'),
    ).toBe(
      'Reforms, for example, debt relief, that is, Paris Club, see Figure 2, Volume 3, and others',
    );
    expect(normalizeForSpeech('I read Chapter IV about World War II — a turning point.')).toBe(
      'I read Chapter 4 about World War 2, a turning point.',
    );
    expect(normalizeForSpeech('Visit https://example.com/notes or www.example.org today.')).toBe(
      'Visit or today.',
    );
  });

  it('normalizes SSML text nodes while preserving XML tags and boundary spaces', () => {
    const ssml =
      '<speak xml:lang="en-US"><mark name="0"/>During 2000-2007 <mark name="1"/>see pp. 12-18.</speak>';
    expect(normalizeSSMLForSpeech(ssml)).toBe(
      '<speak xml:lang="en-US"><mark name="0"/>During 2000 to 2007 <mark name="1"/>see pages 12 to 18.</speak>',
    );
  });
});
