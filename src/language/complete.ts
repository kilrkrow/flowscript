/**
 * Autocomplete: decide what kind of thing is being typed at the cursor and
 * list candidates. Pure functions; the Monaco glue maps them to items.
 */

import { SHAPE_KEYWORDS, DIRECTIVE_KEYS } from '../parser/lexer.js';
import { listThemes } from '../themes/index.js';
import { TITLE_POSITIONS } from '../render/svg.js';
import type { FlowIndex } from './analyze.js';
import { needsQuotes } from './rename.js';

export type CompletionKind =
  | 'directive' | 'directive-value' | 'shape-keyword'
  | 'alias' | 'node-name' | 'line-start'
  | 'title-snippet' | 'frontmatter-key';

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
  /** For line-start: the line so far could be "title", so the Title snippet is offered too. */
  titleSnippet?: boolean;
}

export interface CompletionCandidate {
  label: string;
  /** Text to insert, when it differs from label. */
  insertText?: string;
  detail?: string;
  kind: 'node' | 'keyword' | 'directive' | 'value' | 'alias' | 'condition' | 'snippet';
  /** Lower sorts first. */
  rank: number;
  /**
   * For the Title snippet: the typed text is removed and this snippet
   * (Monaco syntax, with tab stops) goes in at (line, col) instead, which may
   * be the top of the file rather than the cursor.
   */
  titleBlock?: { line: number; col: number; snippet: string };
}

/** Frontmatter keys that are drawn on the diagram (the title block). */
export const TITLE_KEYS = ['title', 'subtitle', 'author'] as const;

/** Where the `---` block is: 1-based line numbers of its two fences, or null. */
function frontmatterLines(lines: string[]): { open: number; close: number } | null {
  let i = 0;
  while (i < lines.length && lines[i].trim() === '') i++;
  if (i >= lines.length || lines[i].trim() !== '---') return null;
  for (let j = i + 1; j < lines.length; j++) if (lines[j].trim() === '---') return { open: i + 1, close: j + 1 };
  return null;
}

/**
 * The Title snippet for this file: the whole `---` block at the top, or, when
 * the file already has one, only its missing title keys (issue #72). Null when
 * the block already has every key.
 */
export function titleBlockPlan(source: string): { line: number; col: number; snippet: string } | null {
  const lines = source.split('\n');
  const fm = frontmatterLines(lines);
  const placeholder: Record<string, string> = { title: 'Title', subtitle: 'Subtitle', author: 'Author' };
  if (!fm) {
    const body = TITLE_KEYS.map((k, i) => `${k}: \${${i + 1}:${placeholder[k]}}`).join('\n');
    return { line: 1, col: 1, snippet: `---\n${body}\n---\n` };
  }
  const have = new Set(lines.slice(fm.open, fm.close - 1).map(l => l.split(':')[0].trim().toLowerCase()));
  const missing = TITLE_KEYS.filter(k => !have.has(k));
  if (!missing.length) return null;
  const body = missing.map((k, i) => `${k}: \${${i + 1}:${placeholder[k]}}`).join('\n');
  return { line: fm.open + 1, col: 1, snippet: body + '\n' };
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
  const prefix = (lines[line - 1] ?? '').slice(0, col - 1);
  let m: RegExpMatchArray | null;
  // Inside the --- block: only the title keys, at the start of a line.
  if (inFrontmatter(lines, line)) {
    if ((m = prefix.match(/^(\s*)([a-zA-Z]*)$/))) return { kind: 'frontmatter-key', startCol: m[1].length + 1 };
    return null;
  }
  // "---" on the first line of a file with no --- block yet: the Title snippet.
  if (line === 1 && /^-{1,3}$/.test(prefix) && !frontmatterLines(lines.slice(1))) {
    return { kind: 'title-snippet', startCol: 1 };
  }
  if (/^\s*\/\//.test(prefix) || /\s\/\/.*$/.test(prefix)) return null;
  // "tit" … "title" alone on a line, outside the --- block: offer the Title snippet too.
  if ((m = prefix.match(/^(\s*)([a-zA-Z]{3,5})$/)) && 'title'.startsWith(m[2].toLowerCase())) {
    return { kind: 'line-start', startCol: m[1].length + 1, titleSnippet: true };
  }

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
      (m = prefix.match(/(?:->|~>|,)\s*((?:'[^']*'\s*|[^\s:,'"#@]{1,10}\s*:\s*)?)(#[a-zA-Z]+\s+)?("?)((?:[^,:{}"@#]|[^\s,:{}"@#]@)*)$/))) {
    const typed = m[4].replace(/^\s+/, '');
    return {
      kind: 'node-name',
      startCol: col - typed.length,
      conditionAllowed: !m[1] && !m[2] && !m[3],
      quoted: m[3] === '"',
    };
  }
  // Start of a line: a shape name or a #keyword.
  if ((m = prefix.match(/^(\s*)(?![\-~'/])((?:[^,:{}"@#]|[^\s,:{}"@#]@)+)?$/))) {
    return { kind: 'line-start', startCol: m[1].length + 1 };
  }
  return null;
}

/** Candidates for a context, ranked; Monaco does the fuzzy filtering. */
export function completionCandidates(
  source: string, index: FlowIndex, line: number, col: number, ctx: CompletionContext,
): CompletionCandidate[] {
  switch (ctx.kind) {
    case 'title-snippet':
      return titleSnippet(source);
    case 'frontmatter-key': {
      const lines = source.split('\n');
      const fm = frontmatterLines(lines);
      const have = new Set(fm ? lines.slice(fm.open, fm.close - 1)
        .filter((_, i) => fm.open + 1 + i !== line)
        .map(l => l.split(':')[0].trim().toLowerCase()) : []);
      return TITLE_KEYS.filter(k => !have.has(k))
        .map((k, i) => ({ label: k, insertText: `${k}: `, kind: 'directive' as const, rank: i }));
    }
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
      if (ctx.titleSnippet) out.unshift(...titleSnippet(source));
      return out;
    }
  }
}

function titleSnippet(source: string): CompletionCandidate[] {
  const plan = titleBlockPlan(source);
  return plan ? [{
    label: 'Title', insertText: '', detail: 'title, subtitle and author block',
    kind: 'snippet', rank: -1, titleBlock: plan,
  }] : [];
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
    const insertText = needsQuotes(node.label) && !ctx.quoted && ctx.kind === 'node-name' ? `"${node.label}"` : undefined;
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
