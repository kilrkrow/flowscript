/**
 * Balanced label wrapping.
 *
 * Splits a label into the fewest lines that fit `maxChars`, then picks
 * the break points that make the longest line as short as possible, so
 * a two-line label reads as two even halves rather than one full line
 * and a stub. Small tweaks keep lines readable:
 *
 *   - a word may also break after "/" inside it ("Control/" + "Operations")
 *   - a standalone "&", "/", "-" or "–" sticks to the word before it, so no
 *     line starts with one
 *   - a line should not end on a short connector ("to", "of", "or", …)
 *
 * Deterministic: the same label and limit always give the same lines.
 */

const CONNECTORS = new Set([
  'a', 'an', 'the', 'to', 'of', 'or', 'and', 'for', 'in', 'on', 'at', 'by', 'with', 'if',
]);
const GLUE_LEFT = new Set(['&', '/', '-', '–', '—']);
/** Penalty, in characters, for a line that ends on a connector word. */
const DANGLE_PENALTY = 3;

interface Token { text: string; joinBefore: string }

function tokenize(label: string): Token[] {
  const words = label.split(/\s+/).filter(Boolean);
  const tokens: Token[] = [];
  for (const w of words) {
    if (GLUE_LEFT.has(w) && tokens.length > 0) {
      tokens[tokens.length - 1].text += ' ' + w;
      continue;
    }
    // Break opportunities after an internal slash: "Control/Operations".
    const parts = w.split(/(?<=\/)(?=[^/])/);
    parts.forEach((p, i) => tokens.push({ text: p, joinBefore: i === 0 ? ' ' : '' }));
  }
  return tokens;
}

function lineText(tokens: Token[], from: number, to: number): string {
  let s = '';
  for (let i = from; i < to; i++) s += (i === from ? '' : tokens[i].joinBefore) + tokens[i].text;
  return s;
}

function endsOnConnector(line: string): boolean {
  const last = line.split(' ').pop()!.toLowerCase();
  return CONNECTORS.has(last);
}

/** Wrap `label` into balanced lines of at most `maxChars` (best effort). */
export function wrapLabelBalanced(label: string, maxChars: number): string[] {
  const text = label.trim();
  if (text.length <= maxChars) return [text];
  const tokens = tokenize(text);
  const n = tokens.length;
  if (n <= 1) return [text];

  // Overlong single tokens can never fit; let them set the floor.
  const limit = Math.max(maxChars, ...tokens.map(t => t.text.length));

  // best[k][i]: minimal cost to lay tokens[0..i) on k lines.
  // Cost = longest line length (+ dangle penalties); lines must fit `limit`.
  const INF = Number.POSITIVE_INFINITY;
  for (let lines = 2; lines <= n; lines++) {
    const cost: number[][] = Array.from({ length: lines + 1 }, () => new Array(n + 1).fill(INF));
    const prev: number[][] = Array.from({ length: lines + 1 }, () => new Array(n + 1).fill(-1));
    cost[0][0] = 0;
    for (let k = 1; k <= lines; k++) {
      for (let i = k; i <= n; i++) {
        for (let j = k - 1; j < i; j++) {
          if (cost[k - 1][j] === INF) continue;
          const line = lineText(tokens, j, i);
          if (line.length > limit) continue;
          const pen = i < n && endsOnConnector(line) ? DANGLE_PENALTY : 0;
          const c = Math.max(cost[k - 1][j], line.length + pen);
          if (c < cost[k][i]) { cost[k][i] = c; prev[k][i] = j; }
        }
      }
    }
    if (cost[lines][n] === INF) continue;
    const out: string[] = [];
    let i = n;
    for (let k = lines; k > 0; k--) {
      const j = prev[k][i];
      out.unshift(lineText(tokens, j, i));
      i = j;
    }
    return out;
  }
  return [text];
}
