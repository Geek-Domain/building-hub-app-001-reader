const isEnglish = (lang: string) => !lang || /^(?:en|eng|und)(?:[-_]|$)/i.test(lang);
const saintName =
  /^(?:Petersburg|Louis|Paul|John|George|Mary|James|Peter|Thomas|Andrew|Francis|Patrick|Joseph|Martin|Augustine|Helena|Lucia|Vincent|Charles|Michael|Anne|David|Bernard|Lawrence|Anthony|Mark|Matthew|Luke|Nicholas|Catherine|Clair|Denis|Peters|Albans|Ives|Kitts|Moritz|Petersburgh)\b/i;

function spokenProse(text: string, lang: string, following = '') {
  const prose = text.replace(
    /([\p{L}]{3,}|[.!?,'”’"])[⁰¹²³⁴⁵⁶⁷⁸⁹]+(?=$|[\s,.;:!?)”’])/gu,
    (match, before: string) =>
      /^(?:sin|cos|tan|log|mmol|mol|sec|deg)$/i.test(before) ? match : before,
  );
  if (!isEnglish(lang)) return prose;
  return prose
    .replace(/\bSt[ \t]*\.[ \t]*/gi, (token: string, offset: number) => {
      const rest = prose.slice(offset + token.length);
      if (!saintName.test(rest || following)) return token;
      return 'Saint' + (rest || /\s$/.test(token) ? ' ' : '');
    })
    .replace(/\bUSAID\b/gi, 'U S Aid');
}
const MONTHS = new Map<string, string>([
  ['jan', 'January'],
  ['feb', 'February'],
  ['mar', 'March'],
  ['apr', 'April'],
  ['may', 'May'],
  ['jun', 'June'],
  ['jul', 'July'],
  ['aug', 'August'],
  ['sep', 'September'],
  ['sept', 'September'],
  ['oct', 'October'],
  ['nov', 'November'],
  ['dec', 'December'],
]);

const DAYS = new Map<string, string>([
  ['mon', 'Monday'],
  ['tue', 'Tuesday'],
  ['tues', 'Tuesday'],
  ['wed', 'Wednesday'],
  ['thu', 'Thursday'],
  ['thur', 'Thursday'],
  ['thurs', 'Thursday'],
  ['fri', 'Friday'],
  ['sat', 'Saturday'],
  ['sun', 'Sunday'],
]);

const CURRENCY_WORDS = new Map<string, string>([
  ['$', 'dollars'],
  ['£', 'pounds'],
  ['€', 'euros'],
  ['₦', 'naira'],
]);

const MAGNITUDE_WORDS = new Map<string, string>([
  ['k', 'thousand'],
  ['m', 'million'],
  ['b', 'billion'],
  ['t', 'trillion'],
]);

const ROMAN_VALUES = new Map<string, number>([
  ['I', 1],
  ['V', 5],
  ['X', 10],
  ['L', 50],
  ['C', 100],
  ['D', 500],
  ['M', 1000],
]);

function parseRoman(token: string): number | null {
  if (!token || !/^[IVXLCDM]+$/.test(token)) return null;
  let total = 0;
  for (let i = 0; i < token.length; i++) {
    const cur = ROMAN_VALUES.get(token[i]!);
    const next = i + 1 < token.length ? (ROMAN_VALUES.get(token[i + 1]!) ?? 0) : 0;
    if (!cur) return null;
    total += cur < next ? -cur : cur;
  }
  return total > 0 && total <= 3999 ? total : null;
}

function expandShortYear(startYear: string, endTwoDigit: string): string {
  const startNum = Number(startYear);
  const endNum = Number(endTwoDigit);
  if (!Number.isInteger(startNum) || !Number.isInteger(endNum)) return endTwoDigit;
  const century = Math.floor(startNum / 100) * 100;
  let expanded = century + endNum;
  if (expanded < startNum) expanded += 100;
  return String(expanded);
}

/**
 * Normalizes written prose (bare URLs, date/year ranges, page ranges,
 * currencies, academic abbreviations, scoped Roman numerals, and dashes)
 * into natural spoken phrasing for offline and cloud TTS engines.
 */
export function normalizeForSpeech(text: string, language = ''): string {
  if (typeof text !== 'string' || !text) return text;
  let out = spokenProse(text, language);

  // 0. Strip bare website URLs so engines do not spell them out character-by-character.
  out = out.replace(/\b(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi, ' ');

  // 1. Decade ranges: 1980s-1990s -> 1980s to 1990s
  out = out.replace(/\b((?:1\d|20)\d0s)\s*[-–—]\s*((?:1\d|20)\d0s)\b/g, '$1 to $2');

  // 2. Full 4-digit year ranges: 2000-2007, 2000–2007, 2000—2007 -> 2000 to 2007
  out = out.replace(/\b((?:1\d|20)\d{2})\s*[-–—]\s*((?:1\d|20)\d{2})\b/g, '$1 to $2');

  // 3. Abbreviated year ranges: 1999-04, 2001-07 -> 1999 to 2004, 2001 to 2007
  out = out.replace(
    /\b((?:1\d|20)\d{2})\s*[-–—]\s*(\d{2})\b/g,
    (_, y1: string, y2: string) => `${y1} to ${expandShortYear(y1, y2)}`,
  );

  // 4. Time ranges: 9:00-17:00, 8am-5pm -> 9:00 to 17:00, 8am to 5pm
  out = out.replace(
    /\b(\d{1,2}(?::\d{2})?(?:[ \t]*(?:am|pm|a\.m\.|p\.m\.))?)\s*[-–—]\s*(\d{1,2}(?::\d{2})?(?:[ \t]*(?:am|pm|a\.m\.|p\.m\.))?)\b/gi,
    (full, t1: string, t2: string) => {
      if (!t1.includes(':') && !t2.includes(':') && !/(?:am|pm|a\.m\.|p\.m\.)/i.test(t1 + t2)) {
        return full;
      }
      return `${t1.trim()} to ${t2.trim()}`;
    },
  );

  // 5. Calendar month & weekday ranges: Jan-Mar, Mon-Fri, January–March
  const monthPat = Array.from(MONTHS.keys()).join('|');
  out = out.replace(
    new RegExp(
      `\\b(${monthPat}|January|February|March|April|June|July|August|September|October|November|December)\\.?\\s*[-–—]\\s*(${monthPat}|January|February|March|April|June|July|August|September|October|November|December)\\.?\\b`,
      'gi',
    ),
    (_, m1: string, m2: string) => {
      const full1 = MONTHS.get(m1.toLowerCase()) || m1;
      const full2 = MONTHS.get(m2.toLowerCase()) || m2;
      return `${full1} to ${full2}`;
    },
  );

  const dayPat = Array.from(DAYS.keys()).join('|');
  out = out.replace(
    new RegExp(
      `\\b(${dayPat}|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\\.?\\s*[-–—]\\s*(${dayPat}|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\\.?\\b`,
      'gi',
    ),
    (_, d1: string, d2: string) => {
      const full1 = DAYS.get(d1.toLowerCase()) || d1;
      const full2 = DAYS.get(d2.toLowerCase()) || d2;
      return `${full1} to ${full2}`;
    },
  );

  // 6. Currency ranges with optional magnitudes: $50-$100, £10-£20, ₦5,000-₦10,000
  out = out.replace(
    /([$£€₦])\s*(\d[\d,.]*)([kmb])?\s*[-–—]\s*(?:\1\s*)?(\d[\d,.]*)([kmb])?\b/gi,
    (
      _,
      sym: string,
      n1: string,
      mag1: string | undefined,
      n2: string,
      mag2: string | undefined,
    ) => {
      const unit = CURRENCY_WORDS.get(sym) || sym;
      const m1 = mag1 ? ` ${MAGNITUDE_WORDS.get(mag1.toLowerCase())}` : '';
      const m2 = mag2 ? ` ${MAGNITUDE_WORDS.get(mag2.toLowerCase())}` : '';
      return `${n1}${m1} to ${n2}${m2} ${unit}`;
    },
  );

  // 7. Single currency magnitudes: $1.5B, $200M, £50k, ₦500k
  out = out.replace(
    /([$£€₦])\s*(\d[\d,.]*)([kmbt])\b/gi,
    (_, sym: string, num: string, mag: string) => {
      const unit = CURRENCY_WORDS.get(sym) || sym;
      const magWord = MAGNITUDE_WORDS.get(mag.toLowerCase()) || mag;
      return `${num} ${magWord} ${unit}`;
    },
  );

  // 8. Percentage ranges: 10-15%, 10%–15% -> 10 to 15 percent
  out = out.replace(/\b(\d[\d.,]*)\s*%?\s*[-–—]\s*(\d[\d.,]*)\s*%/g, '$1 to $2 percent');

  // 9. Page & chapter ranges: pp. 12-45, p. 4-9, pages 10-20, Chapters 1-3
  out = out.replace(
    /\b(pp\.?|pages?)\s+(\d+)\s*[-–—]\s*(\d+)\b/gi,
    (_, prefix: string, a: string, b: string) => {
      const label =
        prefix.toLowerCase().startsWith('pp') || prefix.toLowerCase() === 'pages'
          ? 'pages'
          : 'page';
      return `${label} ${a} to ${b}`;
    },
  );
  out = out.replace(
    /\b(chapters?|ch\.?|sections?|sec\.?|parts?|figs?\.?|figures?|tables?|vols?\.?|volumes?)\s+(\d+)\s*[-–—]\s*(\d+)\b/gi,
    (_, label: string, a: string, b: string) => `${label} ${a} to ${b}`,
  );

  // 10. General positive numeric ranges (avoid equations like "x = 5 - 3" or negatives)
  out = out.replace(
    /(^|[\s([;:])(\d[\d,.]*)\s*[-–—]\s*(\d[\d,.]*)\b/g,
    (full, lead: string, a: string, b: string, offset: number, source: string) => {
      const before = source.slice(Math.max(0, offset - 3), offset);
      if (/[=+*/×÷<>]/.test(before) || lead === '') {
        if (/\d\s+[-–—]\s+\d/.test(full)) return full;
      }
      if (/\d\s+-\s+\d/.test(full.slice(lead.length))) {
        return full;
      }
      return `${lead}${a} to ${b}`;
    },
  );

  // 11. Scoped Roman numerals after structural titles (preserve pronoun "I")
  out = out.replace(
    /\b(Chapter|Part|Book|Section|Volume|Vol\.|Act|World War|Phase|Article)\s+([IVXLCDM]+)\b/g,
    (full, prefix: string, roman: string) => {
      const val = parseRoman(roman);
      if (val === null) return full;
      const cleanPrefix = prefix === 'Vol.' ? 'Volume' : prefix;
      return `${cleanPrefix} ${val}`;
    },
  );

  // 12. Academic & editorial abbreviations
  out = out
    .replace(/\be\.g\.,?\s*/gi, 'for example, ')
    .replace(/\bi\.e\.,?\s*/gi, 'that is, ')
    .replace(/\bet\s+al\./gi, 'and others')
    .replace(/\betc\./gi, 'et cetera')
    .replace(/\bvs\./gi, 'versus')
    .replace(/\bpp\.\s*(\d+)/gi, 'pages $1')
    .replace(/\bp\.\s*(\d+)/gi, 'page $1')
    .replace(/\bFig\.\s*(\d+)/gi, 'Figure $1')
    .replace(/\bVol\.\s*(\d+)/gi, 'Volume $1')
    .replace(/\bCh\.\s*(\d+)/gi, 'Chapter $1')
    .replace(/\bNo\.\s*(\d+)/gi, 'Number $1');

  // 13. Slashes & spaced editorial dashes
  out = out.replace(/\band\/or\b/gi, 'and or').replace(/\s+(?:—|–|--)\s+/g, ', ');

  return out.replace(/[ \t]{2,}/g, ' ').trim();
}

/**
 * Applies `normalizeForSpeech` exclusively to text nodes inside SSML,
 * preserving every XML tag (`<speak>`, `<mark .../>`, `<prosody>`, etc.)
 * and inter-tag boundary whitespace intact.
 */
export function normalizeSSMLForSpeech(ssml: string, language = ''): string {
  if (typeof ssml !== 'string' || !ssml) return ssml;
  const parts = ssml.split(/(<[^>]+>)/g);
  const languages = [language];
  return parts
    .map((segment, i) => {
      if (segment.startsWith('<')) {
        if (/^<\//.test(segment)) {
          if (languages.length > 1) languages.pop();
        } else if (/^<[\w:]/.test(segment) && !/\/>$/.test(segment)) {
          languages.push(
            /\b(?:xml:)?lang=["']([^"']+)["']/i.exec(segment)?.[1] ?? languages.at(-1)!,
          );
        }
        return segment;
      }
      if (!segment.trim()) return segment;
      const lang = languages.at(-1)!;
      const next = /^<mark\b[^>]*\/>$/i.test(parts[i + 1] || '')
        ? (parts[i + 2] || '').trimStart()
        : '';
      const adjusted = spokenProse(segment, lang, next);
      const leading = /^\s+/.exec(adjusted)?.[0] ?? '';
      const trailing = /\s+$/.exec(adjusted)?.[0] ?? '';
      const normalized = normalizeForSpeech(adjusted, lang);
      return normalized ? `${leading}${normalized}${trailing}` : leading || trailing;
    })
    .join('');
}
