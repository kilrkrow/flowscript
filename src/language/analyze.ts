/**
 * Editor language support: a symbol index over a .flow source.
 *
 * Node identity in FlowScript is the exact label, so "every instance of a
 * shape" is every place the parser resolved to the same node id. This
 * module answers that from the parser itself (parseDetailed) instead of
 * text search, so substrings, comments and edge labels never match.
 *
 * Positions are 1-based line and column, end column exclusive, the same
 * convention Monaco uses.
 */

import { parseDetailed, ParseError } from '../parser/parser.js';
import type { LabelOccurrence, AliasOccurrence } from '../parser/parser.js';
import type { FlowDocument } from '../parser/ast.js';

export type { LabelOccurrence, AliasOccurrence };

export interface SourceRange {
  line: number;
  startCol: number;
  endCol: number;
}

export interface FlowIndex {
  /** null when the source does not parse. */
  doc: FlowDocument | null;
  occurrences: LabelOccurrence[];
  aliases: AliasOccurrence[];
  error?: { message: string; line: number; col: number };
}

export type FlowSymbol =
  | { kind: 'node'; nodeId: string; label: string; occurrence: LabelOccurrence }
  | { kind: 'alias'; name: string; nodeId?: string; occurrence: AliasOccurrence };

/** Build the symbol index. Never throws. */
export function analyze(source: string): FlowIndex {
  try {
    const { doc, occurrences, aliases } = parseDetailed(source);
    return { doc, occurrences, aliases };
  } catch (err) {
    const e = err as Error;
    const line = err instanceof ParseError ? err.line : 1;
    const col = err instanceof ParseError ? err.col : 1;
    return { doc: null, occurrences: [], aliases: [], error: { message: e.message, line, col } };
  }
}

function contains(r: SourceRange, line: number, col: number): boolean {
  // The end column counts too, so a cursor just after a name still finds it.
  return r.line === line && col >= r.startCol && col <= r.endCol;
}

/** The node or alias whose spelling contains (line, col), if any. */
export function symbolAt(index: FlowIndex, line: number, col: number): FlowSymbol | null {
  if (!index.doc) return null;
  for (const a of index.aliases) {
    if (contains(a, line, col)) return { kind: 'alias', name: a.name, nodeId: a.nodeId, occurrence: a };
  }
  for (const o of index.occurrences) {
    if (contains(o, line, col)) {
      const node = index.doc.nodes.get(o.nodeId);
      if (node) return { kind: 'node', nodeId: o.nodeId, label: node.label, occurrence: o };
    }
  }
  return null;
}

/** Every spelling of the symbol, in source order. */
export function occurrencesOf(index: FlowIndex, symbol: FlowSymbol): SourceRange[] {
  const list: SourceRange[] = symbol.kind === 'node'
    ? index.occurrences.filter(o => o.nodeId === symbol.nodeId)
    : index.aliases.filter(a => a.name === symbol.name);
  return dedupeRanges(list);
}

/** Where the symbol is defined: its first line-leading spelling, else its first spelling. */
export function definitionOf(index: FlowIndex, symbol: FlowSymbol): SourceRange {
  const all = symbol.kind === 'node'
    ? index.occurrences.filter(o => o.nodeId === symbol.nodeId)
    : index.aliases.filter(a => a.name === symbol.name);
  return all.find(o => o.kind === 'definition') ?? all[0] ?? symbol.occurrence;
}

export function nodeOccurrences(index: FlowIndex, nodeId: string): LabelOccurrence[] {
  return index.occurrences.filter(o => o.nodeId === nodeId);
}

function dedupeRanges<T extends SourceRange>(list: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const r of list) {
    const k = `${r.line}:${r.startCol}:${r.endCol}`;
    if (!seen.has(k)) { seen.add(k); out.push(r); }
  }
  return out.sort((a, b) => a.line - b.line || a.startCol - b.startCol);
}

export function lineOf(source: string, line: number): string {
  return source.split('\n')[line - 1] ?? '';
}

export function textAt(source: string, r: SourceRange): string {
  return lineOf(source, r.line).slice(r.startCol - 1, r.endCol - 1);
}

/**
 * Ranges for live linked editing at (line, col): every spelling of the node
 * under the cursor whose source text is exactly its label. Returns null when
 * the cursor is not on a node name or the node is spelled only once.
 */
export function linkedRanges(source: string, index: FlowIndex, line: number, col: number): SourceRange[] | null {
  const sym = symbolAt(index, line, col);
  if (!sym || sym.kind !== 'node') return null;
  const ranges = occurrencesOf(index, sym).filter(r => textAt(source, r) === sym.label);
  if (ranges.length < 2) return null;
  if (!ranges.some(r => contains(r, line, col))) return null;
  return ranges;
}
