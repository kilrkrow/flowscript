/**
 * Autocomplete: decide what kind of thing is being typed at the cursor and
 * list candidates. Pure functions; the Monaco glue maps them to items.
 */

import { SHAPE_KEYWORDS, DIRECTIVE_KEYS } from '../parser/lexer.js';
import { listThemes } from '../themes/index.js';
import { TITLE_POSITIONS } from '../render/svg.js';
import type { FlowIndex } from './analyze.js';

export type CompletionKind =
  | 'directive' | 'directive-value' | 'shape-keyword'
  | 'alias' | 'node-name' | 'line-start';

export interface CompletionContext {
  kind: CompletionKind;
  /** 1-based column where the replaced text starts; it ends at the cursor. */
  startCol: number;
  /** For directive-value: the directive key. */
  key?: string;
  /** True right after an arrow, where a branch condition may come first. */
  conditionAllowed?: boolean;
  /** True when the name will sit inside quotes the user already typed. */
  quoted?: boolean;
}

export interface CompletionCandidate {
  label: string;
  /** Text to insert, when it differs from label. */
  insertText?: string;
  detail?: string;
  kind: 'node' | 'keyword' | 'directive' | 'value' | 'alias' | 'condition';
  /** Lower sorts first. */
  rank: number;
}

const DIRECTIVE_VALUES: Record<string, string[]> = {
  direction: ['TB', 'LR', 'BT', 'RL'],
  layout: ['grid', 'dagre'],
  routing: ['orthogonal', 'bezier', 'polyline'],
  connections: ['implicit', 'explicit'],
  'line-jumps': ['on', 'off'],
  'title-position': [...TITLE_POSITIONS],
};

/** Shape keywords offered for nodes (#group and #lane open blocks instead). */
const NODE_SHAPES = [...SHAPE_KEYWORDS];

function inFrontmatter(lines: string[], line: number): boolean {
  let open = false;
  let seen = 0;
  for (let i = 0; i < line - 1; i++) {
    if (lines[i].trim() === '---') {
      seen++;
      open = seen === 1;
      if (seen === 2) return false;
    }
  }
  return open;
}

/** What is being typed at (line, col)? null when nothing should pop up. */
export function completionContext(source: string, line: number, col: number): CompletionContext | null {
  const lines = source.split('\n');
  if (inFrontmatter(lines, line)) return null;
  const prefix = (lines[line - 1] ?? '').slice(0, col - 1);
  if (/^\s*\/\//.test(prefix) || /\s\/\/.*$/.test(prefix)) return null;
  let m: RegExpMatchArray | null;

  // Directive name: "@the"
  if ((m = prefix.match(/^(\s*)@([\w-]*)$/))) {
    return { kind: 'directive', startCol: m[1].length + 1 };
  }
  // Directive value: "@theme cl"
  if ((m = prefix.match(/^\s*@([\w-]+)\s+(\S*)$/)) && DIRECTIVE_KEYS.has(m[1])) {
    return { kind: 'directive-value', key: m[1], startCol: col - m[2].length };
  }
  // Inside a style block or after an edge label colon-quote: nothing.
  if (/\{[^}]*$/.test(prefix)) return null;

  // Shape keyword: "#dec" at line start or right after an arrow / condition.
  if ((m = prefix.match(/(^\s*|(?:->|~>)\s*(?:'[^']*'\s*|[^\s:,'"]{1,10}\s*:\s*)?)#([a-zA-Z]*)$/))) {
    return { kind: 'shape-keyword', startCol: col - m[2].length - 1 };
  }
  // Alias after an arrow: "-> @po"
  if ((m = prefix.match(/(?:->|~>)\s*(?:'[^']*'\s*|[^\s:,'"]{1,10}\s*:\s*)?@([\w-]*)$/))) {
    return { kind: 'alias', startCol: col - m[1].length - 1 };
  }
  // Arrow target, optionally after a condition and/or a #shape keyword.
  if (/->|~>/.test(prefix) &&
      (m = prefix.match(/(?:->|~>|,)\s*((?:'[^']*'\s*|[^\s:,'"#@]{1,10}\s*:\s*)?)(#[a-zA-Z]+\s+)?("?)([^,:{}"@#]*)$/))) {
    const typed = m[4].replace(/^\s+/, '');
    return {
      kind: 'node-name',
      startCol: col - typed.length,
      conditionAllowed: !m[1] && !m[2] && !m[3],
      quoted: m[3] === '"',
    };
  }
  // Start of a line: a shape name or a #keyword.
  if ((m = prefix.match(/^(\s*)([^,:{}"@#\-~'/][^,:{}"@#]*)?$/))) {
    return { kind: 'line-start', startCol: m[1].length + 1 };
  }
  return null;
}

/** Candidates for a context, ranked; Monaco does the fuzzy filtering. */
export function completionCandidates(
  source: string, index: FlowIndex, line: number, col: number, ctx: CompletionContext,
): CompletionCandidate[] {
  switch (ctx.kind) {
    case 'directive':
      return [...DIRECTIVE_KEYS].map((k, i) => ({ label: '@' + k, kind: 'directive' as const, rank: i }));
    case 'directive-value': {
      const values = ctx.key === 'theme' ? listThemes() : DIRECTIVE_VALUES[ctx.key ?? ''] ?? [];
      return values.map((v, i) => ({ label: v, kind: 'value' as const, rank: i }));
    }
    case 'shape-keyword':
      return NODE_SHAPES.map((k, i) => ({ label: '#' + k, kind: 'keyword' as const, rank: i }));
    case 'alias': {
      const seen = new Set<string>();
      const out: CompletionCandidate[] = [];
      for (const a of index.aliases) {
        if (a.kind !== 'definition' || seen.has(a.name)) continue;
        seen.add(a.name);
        const label = a.nodeId ? index.doc?.nodes.get(a.nodeId)?.label : undefined;
        out.push({ label: '@' + a.name, detail: label, kind: 'alias', rank: 0 });
      }
      return out;
    }
    case 'node-name':
    case 'line-start': {
      const out = nodeCandidates(index, line, col, ctx);
      if (ctx.kind === 'node-name' && ctx.conditionAllowed) {
        out.push(...conditionCandidates(index));
      }
      if (ctx.kind === 'line-start' || ctx.conditionAllowed) {
        out.push(...NODE_SHAPES.map((k, i) => ({ label: '#' + k, kind: 'keyword' as const, rank: 2000 + i })));
      }
      return out;
    }
  }
}

function nodeCandidates(index: FlowIndex, line: number, col: number, ctx: CompletionContext): CompletionCandidate[] {
  const doc = index.doc;
  if (!doc) return [];
  const out: CompletionCandidate[] = [];
  for (const node of doc.nodes.values()) {
    const occs = index.occurrences.filter(o => o.nodeId === node.id);
    // Skip the half-typed name under the cursor (it parses as a node of its own).
    const elsewhere = occs.filter(o => !(o.line === line && o.startCol <= col && o.endCol >= ctx.startCol));
    if (occs.length > 0 && elsewhere.length === 0) continue;
    // Rank by distance from the cursor line; the line being typed (usually
    // the arrow's own source) ranks last.
    const nearest = elsewhere.filter(o => o.line !== line)
      .reduce((d, o) => Math.min(d, Math.abs(o.line - line)), Infinity);
    const needsQuote = /[,:{}"@#']|->|~>|(^|\s)\/\//.test(node.label);
    const insertText = needsQuote && !ctx.quoted && ctx.kind === 'node-name' ? `"${node.label}"` : undefined;
    out.push({
      label: node.label,
      insertText,
      detail: `${node.shape}${elsewhere[0] ? ` · line ${elsewhere[0].line}` : ''}`,
      kind: 'node',
      rank: Number.isFinite(nearest) ? nearest : 1000,
    });
  }
  return out;
}

function conditionCandidates(index: FlowIndex): CompletionCandidate[] {
  // Conditions already used in the file (their spelling wins), then yes/no.
  const byKey = new Map<string, string>();
  for (const e of index.doc?.edges ?? []) {
    if (e.condition && !byKey.has(e.condition.toLowerCase())) byKey.set(e.condition.toLowerCase(), e.condition);
  }
  for (const c of ['yes', 'no']) if (!byKey.has(c)) byKey.set(c, c);
  return [...byKey.values()].map((c, i) => ({
    label: `'${c}'`, insertText: `'${c}' `, detail: 'branch condition', kind: 'condition' as const, rank: 1500 + i,
  }));
}
