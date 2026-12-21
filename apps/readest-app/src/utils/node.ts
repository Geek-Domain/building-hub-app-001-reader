export const createRejectFilter = ({
  tags = [],
  classes = [],
  attributes = [],
  attributeTokens = [],
  contents = [],
}: {
  tags?: string[];
  classes?: string[];
  attributes?: string[];
  /**
   * Reject elements whose space-separated attribute value contains any of the
   * given tokens, optionally constrained to a tag name. Matches the way CSS
   * `[attr~="token"]` selectors work — e.g. `aside[epub:type~="footnote"]`.
   */
  attributeTokens?: { tag?: string; attribute: string; tokens: string[] }[];
  contents?: { tag: string; content: RegExp }[];
}) => {
  const tagSet = new Set(['script', 'style', ...tags]);
  const classSet = new Set(classes);
  const attrSet = new Set(attributes);
  const tokenAttrMap = new Map<string, Array<{ tag?: string; tokens: Set<string> }>>();
  for (const { tag, attribute, tokens } of attributeTokens) {
    let entries = tokenAttrMap.get(attribute);
    if (!entries) {
      entries = [];
      tokenAttrMap.set(attribute, entries);
    }
    entries.push({ tag, tokens: new Set(tokens) });
  }
  const contentMap = new Map<string, RegExp[]>();
  for (const { tag, content } of contents) {
    let patterns = contentMap.get(tag);
    if (!patterns) {
      patterns = [];
      contentMap.set(tag, patterns);
    }
    patterns.push(content);
  }
  const hasAttrChecks = classSet.size > 0 || attrSet.size > 0 || tokenAttrMap.size > 0;
  return (node: Node): number => {
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as Element;
      const name = el.tagName.toLowerCase();
      if (tagSet.has(name)) {
        return NodeFilter.FILTER_REJECT;
      }
      if (hasAttrChecks && el.attributes.length > 0) {
        for (let i = 0; i < el.attributes.length; i++) {
          const attr = el.attributes[i]!;
          const attrName = attr.name;
          if (attrName === 'class' && classSet.size > 0 && attr.value) {
            const clsTokens = attr.value.split(/\s+/);
            for (const cls of clsTokens) {
              if (classSet.has(cls)) {
                return NodeFilter.FILTER_REJECT;
              }
            }
          }
          if (attrSet.has(attrName)) {
            return NodeFilter.FILTER_REJECT;
          }
          const rules = tokenAttrMap.get(attrName);
          if (rules && attr.value) {
            const valueTokens = attr.value.split(/\s+/);
            for (const rule of rules) {
              if (rule.tag && rule.tag !== name) continue;
              if (valueTokens.some((token) => rule.tokens.has(token))) {
                return NodeFilter.FILTER_REJECT;
              }
            }
          }
        }
      }
      const tagContents = contentMap.get(name);
      if (tagContents) {
        const text = el.textContent || '';
        if (tagContents.some((content) => content.test(text))) {
          return NodeFilter.FILTER_REJECT;
        }
      }
      return NodeFilter.FILTER_SKIP;
    }
    return NodeFilter.FILTER_ACCEPT;
  };
};
