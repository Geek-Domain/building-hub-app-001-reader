import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanEmDashesInText, emDashTransformer } from '@/services/transformers/emDash';
import type { TransformContext } from '@/services/transformers/types';
import { getPageProgressionRTL } from '@/libs/document';
import type { ViewSettings } from '@/types/book';

const makeCtx = (content: string, viewSettings: Partial<ViewSettings> = {}): TransformContext => ({
  bookKey: 'book-1',
  viewSettings: viewSettings as ViewSettings,
  width: 800,
  height: 1200,
  isFixedLayout: false,
  userLocale: 'en',
  content,
  transformers: ['emDash'],
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('cleanEmDashesInText', () => {
  test('replaces closed and spaced mid-sentence em dashes with clean comma pauses', () => {
    expect(cleanEmDashesInText('due mainly to three things—good management')).toBe(
      'due mainly to three things, good management',
    );
    expect(cleanEmDashesInText('zero per capita income growth — meaning more poverty')).toBe(
      'zero per capita income growth, meaning more poverty',
    );
  });

  test('handles trailing, post-punctuation, and line-leading em dashes cleanly', () => {
    expect(cleanEmDashesInText('Wait a second—')).toBe('Wait a second...');
    expect(cleanEmDashesInText('He paused.— Then left.')).toBe('He paused. Then left.');
    expect(cleanEmDashesInText('—Hello there')).toBe('Hello there');
  });
});

describe('emDashTransformer', () => {
  test('cleans em dashes in strict XHTML while preserving attributes, code, style, and prolog', async () => {
    vi.stubEnv('NEXT_PUBLIC_BUILDING_HUB', 'true');
    const xhtml =
      '<?xml version="1.0" encoding="utf-8"?>' +
      '<html xmlns="http://www.w3.org/1999/xhtml"><body>' +
      '<p title="keep—attr">three things&#x2014;good management &#x2014; and clear prose.</p>' +
      '<code>const x = "a—b";</code>' +
      '<pre>raw—block</pre>' +
      '<style>.cls::before{content:"—"}</style>' +
      '</body></html>';
    const result = await emDashTransformer.transform(makeCtx(xhtml));
    expect(result).toContain('<?xml version="1.0" encoding="utf-8"?>');
    expect(result).toContain('three things, good management, and clear prose.');
    expect(result).toContain('title="keep—attr"');
    expect(result).toContain('<code>const x = "a—b";</code>');
    expect(result).toContain('<pre>raw—block</pre>');
    expect(result).toContain('content:"—"');
  });

  test('cleans HTML &mdash; entities safely', async () => {
    vi.stubEnv('NEXT_PUBLIC_BUILDING_HUB', 'true');
    const html =
      '<!DOCTYPE html><html><body><p>Growth &mdash; meaning more jobs.</p></body></html>';
    const result = await emDashTransformer.transform(makeCtx(html));
    expect(result).toContain('Growth, meaning more jobs.');
  });

  test('respects cleanEmDashes: false even when Building Hub mode is enabled', async () => {
    vi.stubEnv('NEXT_PUBLIC_BUILDING_HUB', 'true');
    const input = '<html><body><p>three things—good management.</p></body></html>';
    const result = await emDashTransformer.transform(makeCtx(input, { cleanEmDashes: false }));
    expect(result).toBe(input);
  });
});

describe('getPageProgressionRTL', () => {
  test('forces LTR when writingMode is explicitly horizontal-tb even if book or UI is RTL', () => {
    expect(getPageProgressionRTL('horizontal-tb', 'rtl', true)).toBe(false);
    expect(getPageProgressionRTL('horizontal-rl', 'ltr', false)).toBe(true);
    expect(getPageProgressionRTL('vertical-rl', 'ltr', false)).toBe(true);
    expect(getPageProgressionRTL('auto', 'rtl', false)).toBe(true);
    expect(getPageProgressionRTL('auto', 'ltr', true)).toBe(false);
    expect(getPageProgressionRTL('auto', undefined, true)).toBe(true);
    expect(getPageProgressionRTL('auto', undefined, false)).toBe(false);
  });
});
