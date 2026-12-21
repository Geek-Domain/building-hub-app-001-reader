import { isBuildingHub } from '@/services/buildingHub';
import type { TransformContext, Transformer } from './types';

const SKIPPED_PARENTS_SELECTOR = 'script, style, pre, code, kbd, samp, textarea, noscript, svg';

export const cleanEmDashesInText = (text: string): string => {
  if (!text.includes('\u2014')) return text;
  return (
    text
      // Em dash at the end of a clause/sentence (optionally before closing quotes/brackets)
      .replace(/\s*\u2014(?=[”’"')\]]*\s*$)/g, '...')
      // Em dash right after punctuation: collapse cleanly to a single space
      .replace(/(?<=[,.;:!?])\s*\u2014\s*/g, ' ')
      // Leading em dash at start of line or dialogue
      .replace(/(^|\n)\s*\u2014\s*/g, '$1')
      // Mid-sentence em dash (closed or spaced): replace with a comma pause
      .replace(/\s*\u2014\s*/g, ', ')
  );
};

export const emDashTransformer: Transformer = {
  name: 'emDash',
  transform: async (ctx: TransformContext): Promise<string> => {
    const enabled = ctx.viewSettings?.cleanEmDashes ?? isBuildingHub();
    if (!enabled) return ctx.content;
    if (!ctx.content.includes('\u2014') && !/&mdash;|&#0*8212;|&#x0*2014;/i.test(ctx.content)) {
      return ctx.content;
    }

    const prologMatch = ctx.content.match(
      /^(\s*(?:<\?xml[\s\S]*?\?>\s*)?(?:<!DOCTYPE[^>]*>\s*)?)/i,
    );
    const prolog = prologMatch?.[1] ?? '';
    const isXhtml = /^\s*<\?xml\b|xmlns="http:\/\/www\.w3\.org\/1999\/xhtml"/i.test(ctx.content);

    const parser = new DOMParser();
    let doc = parser.parseFromString(ctx.content, isXhtml ? 'application/xhtml+xml' : 'text/html');
    let serializedAsXhtml = isXhtml;
    if (isXhtml && doc.getElementsByTagName('parsererror').length > 0) {
      doc = parser.parseFromString(ctx.content, 'text/html');
      serializedAsXhtml = false;
    }

    const root = doc.body ?? doc.documentElement;
    if (!root) return ctx.content;

    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      const parent = node.parentElement;
      if (node.nodeValue && (!parent || !parent.closest(SKIPPED_PARENTS_SELECTOR))) {
        const cleaned = cleanEmDashesInText(node.nodeValue);
        if (cleaned !== node.nodeValue) {
          node.nodeValue = cleaned;
        }
      }
      node = walker.nextNode();
    }

    if (serializedAsXhtml) {
      const serialized = new XMLSerializer().serializeToString(doc.documentElement);
      return prolog && !serialized.startsWith('<?xml') ? `${prolog}${serialized}` : serialized;
    }
    const doctypeMatch = prolog.match(/<!DOCTYPE[^>]*>\s*/i);
    return `${doctypeMatch?.[0] ?? ''}${doc.documentElement.outerHTML}`;
  },
};
