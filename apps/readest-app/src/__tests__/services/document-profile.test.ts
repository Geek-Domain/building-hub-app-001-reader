// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { classifyDocumentProfile } from '@/services/tts/documentProfile';

describe('classifyDocumentProfile', () => {
  it('classifies scholarly texts with citations and reference sections as academic', () => {
    const profile = classifyDocumentProfile({
      title: 'Economic Policy Analysis Handbook',
      tocTitles: ['Abstract', '1. Introduction', '2. Methodology', 'References', 'Appendix A'],
      sampleText:
        'As shown by Okonjo-Iweala (2018) and Adesina et al. [12], reforms in 2000-2007 lowered debt (pp. 12-45, Table 2).',
    });

    expect(profile.type).toBe('academic');
    expect(profile.confidence).toBeGreaterThan(0.75);
    expect(profile.recommendedRate).toBe(1.0);
    expect(profile.skipFootnotes).toBe(true);
    expect(profile.normalizeSpeech).toBe(true);
  });

  it('classifies dialogue-rich fiction with narrative chapters as novel', () => {
    const profile = classifyDocumentProfile({
      title: 'The Quiet Harbour',
      tocTitles: ['Prologue', 'Chapter One', 'Chapter Two', 'Epilogue'],
      sampleText:
        '"Are we leaving before dawn?" she asked quietly. He replied, "As soon as the tide turns." "Then gather your coat," he murmured.',
    });

    expect(profile.type).toBe('novel');
    expect(profile.confidence).toBeGreaterThan(0.7);
    expect(profile.recommendedRate).toBe(1.15);
    expect(profile.skipFootnotes).toBe(true);
    expect(profile.normalizeSpeech).toBe(true);
  });
});
