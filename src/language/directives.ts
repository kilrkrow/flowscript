/**
 * Read and write `@key value` lines in the source, for the editors' theme and
 * direction menus. The text stays the single source of truth: a menu shows
 * what the file says, and picking an option edits the file.
 */

import { tokenize, type Token } from '../parser/lexer.js';

const isDirective = (t: Token, key: string) => t.type === 'DIRECTIVE' && t.value.split(' ')[0] === key;

/** The value of `@key`, or null when the file doesn't set it. The first one wins, as in the parser. */
export function directiveValue(source: string, key: string): string | null {
  const t = tokenize(source).find(t => isDirective(t, key));
  return t ? t.value.slice(key.length).trim() || null : null;
}

/** Does the diagram use swimlanes? */
export function hasLanes(source: string): boolean {
  return tokenize(source).some(t => t.type === 'SHAPE_KEYWORD' && t.value === 'lane');
}

/**
 * The source with `@key` set to `value`, or without `@key` when `value` is
 * null. A new line goes after the directives at the top of the file, else
 * after the `---` block, else on line 1.
 */
export function setDirective(source: string, key: string, value: string | null): string {
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const lines = source.split(/\r?\n/);
  const tokens = tokenize(source);
  const found = tokens.filter(t => isDirective(t, key));

  if (value === null) {
    const drop = new Set(found.map(t => t.line - 1));
    return lines.filter((_, i) => !drop.has(i)).join(eol);
  }
  if (found.length) {
    const { line, col } = found[0];
    lines[line - 1] = lines[line - 1].slice(0, col - 1) + `@${key} ${value}`;
    return lines.join(eol);
  }
  const header = new Set(['DIRECTIVE', 'FRONTMATTER_DELIM', 'FRONTMATTER_LINE', 'NEWLINE', 'INDENT', 'COMMENT']);
  let after = 0;
  for (const t of tokens) {
    if (!header.has(t.type)) break;
    if (t.type === 'DIRECTIVE' || t.type === 'FRONTMATTER_DELIM') after = t.line;
  }
  lines.splice(after, 0, `@${key} ${value}`);
  return lines.join(eol);
}
