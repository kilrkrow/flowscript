/**
 * Editor hints: near-duplicate shape names (a typo makes a second shape)
 * and shapes that no arrow leads to. Advisory only; the diagram still renders.
 */

import type { FlowIndex, SourceRange } from './analyze.js';
import { nodeOccurrences } from './analyze.js';
import { needsQuotes } from './rename.js';

export interface FlowDiagnostic {
  range: SourceRange;
  severity: 'warning' | 'info';
  message: string;
  /** Quick fix: replace the range with this text. */
  fix?: { title: string; text: string };
}

function norm(s: string): string {
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** Are two distinct labels probably meant to be the same shape? */
export function nearDuplicate(a: string, b: string): boolean {
  if (a === b) return false;
  const na = norm(a), nb = norm(b);
  if (na === nb) return true;
  return Math.min(na.length, nb.length) >= 8 && editDistance(na, nb, 2) <= 2;
}

export function diagnose(index: FlowIndex): FlowDiagnostic[] {
  const doc = index.doc;
  if (!doc) return [];
  const out: FlowDiagnostic[] = [];
  const nodes = [...doc.nodes.values()];
  const count = new Map(nodes.map(n => [n.id, nodeOccurrences(index, n.id).length]));

  // Near-duplicates: flag the less-used spelling, offer the more-used one.
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j];
      if (!nearDuplicate(a.label, b.label)) continue;
      const [minor, major] = (count.get(a.id) ?? 0) > (count.get(b.id) ?? 0) ? [b, a] : [a, b];
      const majorLine = nodeOccurrences(index, major.id)[0]?.line;
      for (const o of nodeOccurrences(index, minor.id)) {
        // A plain unquoted spelling cannot always take quotes; offer no fix then.
        const text = o.quoted || !needsQuotes(major.label) ? major.label : null;
        out.push({
          range: o,
          severity: 'warning',
          message: `"${minor.label}" is a different shape from "${major.label}"${majorLine ? ` (line ${majorLine})` : ''}. Labels must match exactly to connect.`,
          fix: text ? { title: `Change to "${major.label}"`, text } : undefined,
        });
      }
    }
  }

  // Shapes no arrow leads to (other than starts and the very first shape).
  const incoming = new Set(doc.edges.map(e => e.to));
  const firstId = nodes[0]?.id;
  for (const n of nodes) {
    if (n.shape === 'start' || n.shape === 'note' || n.id === firstId || incoming.has(n.id)) continue;
    const def = nodeOccurrences(index, n.id)[0];
    if (!def) continue;
    out.push({ range: def, severity: 'info', message: `No arrow leads to "${n.label}".` });
  }
  return out;
}

/** Text for a hover card on a shape name. */
export function describeNode(index: FlowIndex, nodeId: string): string | null {
  const node = index.doc?.nodes.get(nodeId);
  if (!node) return null;
  const inn = index.doc!.edges.filter(e => e.to === nodeId).length;
  const outn = index.doc!.edges.filter(e => e.from === nodeId).length;
  const spelled = nodeOccurrences(index, nodeId).length;
  return `**${node.label}** · #${node.shape}\n\n${inn} in · ${outn} out · named ${spelled}×`;
}
