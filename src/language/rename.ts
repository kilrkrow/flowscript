/**
 * Rename a shape (or an @id alias) everywhere it is spelled.
 *
 * Edits come from the parser's occurrence index, so only real references
 * change. Before returning, the renamed source is parsed again and its
 * edges are compared with the original's: a rename that would change the
 * graph (for example a short name now read as a branch condition) is refused.
 */

import { DIRECTIVE_KEYS } from '../parser/lexer.js';
import type { FlowDocument } from '../parser/ast.js';
import {
  analyze, symbolAt, occurrencesOf, nodeOccurrences, lineOf,
  type FlowIndex, type SourceRange,
} from './analyze.js';

export interface TextEdit {
  range: SourceRange;
  text: string;
}

export type RenameResult =
  | { ok: true; edits: TextEdit[]; mergesWith?: { label: string; line: number } }
  | { ok: false; error: string };

/** Characters or sequences that end an unquoted label in the lexer. */
export function needsQuotes(name: string): boolean {
  return /[,:{}"#']|->|~>|(^|\s)(@|\/\/)/.test(name);
}

/** Apply non-overlapping edits to a source string. */
export function applyEdits(source: string, edits: TextEdit[]): string {
  const lines = source.split('\n');
  const sorted = [...edits].sort((a, b) => b.range.line - a.range.line || b.range.startCol - a.range.startCol);
  for (const e of sorted) {
    const i = e.range.line - 1;
    const l = lines[i] ?? '';
    lines[i] = l.slice(0, e.range.startCol - 1) + e.text + l.slice(e.range.endCol - 1);
  }
  return lines.join('\n');
}

/** Does this unquoted occurrence start a plain text line (no #shape, no @id)? */
function startsPlainLine(source: string, r: SourceRange): boolean {
  const l = lineOf(source, r.line);
  return l.slice(0, r.startCol - 1).trim() === '';
}

function edgeSignatures(doc: FlowDocument, labelOf: (id: string) => string): string[] {
  return doc.edges.map(e =>
    [labelOf(e.from), labelOf(e.to), e.condition ?? '', e.label ?? '', e.retry ? 'r' : ''].join('\u0001'),
  ).sort();
}

/** Rename whatever symbol sits at (line, col) to newName. */
export function renameAt(source: string, index: FlowIndex, line: number, col: number, newName: string): RenameResult {
  if (!index.doc) return { ok: false, error: 'Fix the parse error first, then rename.' };
  const sym = symbolAt(index, line, col);
  if (!sym) return { ok: false, error: 'Put the cursor on a shape name or an @id to rename it.' };
  if (sym.kind === 'alias') return renameAlias(index, sym.name, newName);
  return renameNode(source, index, sym.nodeId, newName);
}

export function renameNode(source: string, index: FlowIndex, nodeId: string, rawName: string): RenameResult {
  const doc = index.doc;
  if (!doc) return { ok: false, error: 'Fix the parse error first, then rename.' };
  const node = doc.nodes.get(nodeId);
  if (!node) return { ok: false, error: 'Unknown shape.' };

  const newName = rawName.trim();
  if (!newName) return { ok: false, error: 'A shape name cannot be empty.' };
  if (/[\r\n]/.test(newName)) return { ok: false, error: 'A shape name must fit on one line.' };
  if (newName.includes('"')) return { ok: false, error: 'Double quotes are not supported in shape names yet.' };
  if (newName === node.label) return { ok: true, edits: [] };

  const occs = nodeOccurrences(index, nodeId);
  if (occs.length === 0) {
    return { ok: false, error: `"${node.label}" is not spelled out in the text (it is a default or @id label), so there is nothing to rename.` };
  }

  const quote = needsQuotes(newName);
  const edits: TextEdit[] = [];
  for (const o of occsDeduped(index, nodeId)) {
    if (o.quoted) {
      edits.push({ range: o, text: newName });
    } else if (quote) {
      if (startsPlainLine(source, o)) {
        return {
          ok: false,
          error: `"${newName}" needs quotes, and line ${o.line} starts with this name unquoted, where quotes are not allowed. ` +
            `Avoid , : { } @ # ' -> ~> // in the name, or start that line with #process "${newName}".`,
        };
      }
      edits.push({ range: o, text: `"${newName}"` });
    } else {
      edits.push({ range: o, text: newName });
    }
  }

  let mergesWith: { label: string; line: number } | undefined;
  for (const other of doc.nodes.values()) {
    if (other.id !== nodeId && other.label === newName) {
      const first = nodeOccurrences(index, other.id)[0];
      mergesWith = { label: other.label, line: first?.line ?? other.line ?? 0 };
    }
  }

  // Re-parse and compare the graph.
  const after = analyze(applyEdits(source, edits));
  if (!after.doc) return { ok: false, error: `The renamed text would not parse: ${after.error?.message}` };
  const oldLabel = (id: string) => (id === nodeId ? newName : doc.nodes.get(id)?.label ?? id);
  const newLabel = (id: string) => after.doc!.nodes.get(id)?.label ?? id;
  const before = edgeSignatures(doc, oldLabel);
  const now = edgeSignatures(after.doc, newLabel);
  const same = mergesWith
    ? sameSet(before, now)
    : before.length === now.length && before.every((s, i) => s === now[i]);
  const expectedNodes = doc.nodes.size - (mergesWith ? 1 : 0);
  if (!same || after.doc.nodes.size !== expectedNodes) {
    const hint = newName.length <= 10 && !quote
      ? ` A short name before a colon reads as a branch condition; try a longer name, or quote the condition ('${newName}').`
      : '';
    return { ok: false, error: `Renaming to "${newName}" would change the diagram's arrows.${hint}` };
  }

  return { ok: true, edits, mergesWith };
}

function occsDeduped(index: FlowIndex, nodeId: string) {
  const seen = new Set<string>();
  return nodeOccurrences(index, nodeId).filter(o => {
    const k = `${o.line}:${o.startCol}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function sameSet(a: string[], b: string[]): boolean {
  const sa = new Set(a), sb = new Set(b);
  if (sa.size !== sb.size) return false;
  for (const x of sa) if (!sb.has(x)) return false;
  return true;
}

export function renameAlias(index: FlowIndex, oldName: string, rawName: string): RenameResult {
  const newName = rawName.trim().replace(/^@/, '');
  if (!/^[A-Za-z0-9_-]+$/.test(newName)) {
    return { ok: false, error: 'An @id may contain only letters, digits, _ and -.' };
  }
  if (DIRECTIVE_KEYS.has(newName)) return { ok: false, error: `@${newName} is a directive name.` };
  if (newName === oldName) return { ok: true, edits: [] };
  if (index.aliases.some(a => a.name === newName)) return { ok: false, error: `@${newName} is already used.` };
  const sym = index.aliases.find(a => a.name === oldName);
  if (!sym) return { ok: false, error: `Unknown @${oldName}.` };
  const edits = occurrencesOf(index, { kind: 'alias', name: oldName, occurrence: sym })
    .map(r => ({ range: r, text: '@' + newName }));
  return { ok: true, edits };
}
