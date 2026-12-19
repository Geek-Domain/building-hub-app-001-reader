export type DocumentProfileType = 'novel' | 'academic';

export interface DocumentProfileInput {
  title?: string;
  tocTitles?: string[];
  sampleText?: string;
}

export interface DocumentProfileResult {
  type: DocumentProfileType;
  confidence: number;
  reasons: string[];
  recommendedRate: number;
  skipFootnotes: boolean;
  normalizeSpeech: boolean;
}

const ACADEMIC_TOC_CUES =
  /\b(abstract|references|bibliography|appendix|methodology|literature review|acknowledg?ments|index|table of figures|list of tables)\b/i;

const ACADEMIC_TITLE_CUES =
  /\b(journal|proceedings|handbook|monograph|econometrics|macroeconomics|analysis|policy|theory|edition|vol\.|volume)\b/i;

const DIALOGUE_CUE_RE =
  /(?:["“”'][^"“”']{3,}["“”']|\bsaid\b|\breplied\b|\bwhispered\b|\bmurmured\b|\basked\b)/gi;
const CITATION_CUE_RE =
  /(?:\([A-Z][A-Za-z-]+(?:\s+et\s+al\.)?,?\s*(?:19|20)\d{2}[a-z]?\)|\[\d{1,3}(?:[-–,]\d{1,3})*\]|\b(?:et\s+al\.|pp\.\s*\d+|Fig\.\s*\d+|Table\s+\d+|ibid\.|op\.\s*cit\.)\b)/g;

/**
 * Classifies an open book or document as either fiction (`novel`) or
 * scholarly/technical (`academic`) to select clean narration presets.
 */
export function classifyDocumentProfile({
  title = '',
  tocTitles = [],
  sampleText = '',
}: DocumentProfileInput): DocumentProfileResult {
  let academicScore = 0;
  let novelScore = 0;
  const reasons: string[] = [];

  const tocCombined = tocTitles.join(' \n ');
  if (ACADEMIC_TOC_CUES.test(tocCombined)) {
    academicScore += 3;
    reasons.push('Academic TOC structure (Abstract/References/Appendix/Methodology)');
  }
  if (ACADEMIC_TITLE_CUES.test(title)) {
    academicScore += 2;
    reasons.push('Academic title keywords');
  }

  const citationMatches = sampleText.match(CITATION_CUE_RE)?.length ?? 0;
  if (citationMatches >= 2) {
    academicScore += Math.min(4, citationMatches);
    reasons.push(`Detected ${citationMatches} inline citation/reference cues`);
  }

  if (/\b(?:19|20)\d{2}\s*[-–—]\s*(?:19|20)?\d{2}\b/.test(sampleText)) {
    academicScore += 1;
    reasons.push('Contains structured year/date ranges');
  }

  const dialogueMatches = sampleText.match(DIALOGUE_CUE_RE)?.length ?? 0;
  if (dialogueMatches >= 2) {
    novelScore += Math.min(4, dialogueMatches);
    reasons.push(`Detected ${dialogueMatches} narrative dialogue cues`);
  }
  if (/\b(?:Chapter\s+(?:One|Two|Three|1|2|3)|Prologue|Epilogue)\b/i.test(tocCombined)) {
    novelScore += 1;
    reasons.push('Narrative chapter/prologue headings');
  }

  const type: DocumentProfileType = academicScore > novelScore ? 'academic' : 'novel';
  const total = Math.max(1, academicScore + novelScore);
  const lead = Math.abs(academicScore - novelScore);
  const confidence = Number(Math.min(0.99, 0.55 + (lead / total) * 0.44).toFixed(2));

  return {
    type,
    confidence,
    reasons,
    recommendedRate: type === 'academic' ? 1.0 : 1.15,
    skipFootnotes: true,
    normalizeSpeech: true,
  };
}
