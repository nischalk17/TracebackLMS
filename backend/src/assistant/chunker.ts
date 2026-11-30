/**
 * Splits module text into passages for retrieval. Paragraph-aware: paragraphs
 * are packed up to maxChars; a single oversized paragraph is cut with a small
 * overlap so a sentence at the boundary is not lost.
 */
export function chunkText(
  text: string,
  maxChars = 900,
  overlap = 120,
): string[] {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';
  const flush = () => {
    if (current) chunks.push(current);
    current = '';
  };

  for (const para of paragraphs) {
    if (para.length > maxChars) {
      flush();
      for (let start = 0; start < para.length; start += maxChars - overlap) {
        chunks.push(para.slice(start, start + maxChars).trim());
        if (start + maxChars >= para.length) break;
      }
    } else if (current && current.length + para.length + 2 > maxChars) {
      flush();
      current = para;
    } else {
      current = current ? `${current}\n\n${para}` : para;
    }
  }
  flush();
  return chunks;
}

/**
 * A short, readable preview of a passage for the "Passages searched" list: code fences are
 * dropped, whitespace is collapsed, and a long passage is cut at a word boundary with an
 * ellipsis (it used to be cut mid-word with nothing to show it was cut).
 */
export function makeSnippet(text: string, max = 220): string {
  const clean = text
    .replace(/```[a-z]*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  const body = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${body.trimEnd()}…`;
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}
