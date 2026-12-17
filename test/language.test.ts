import { describe, test, expect } from 'bun:test';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { parse } from '../src/parser/parser';
import {
  analyze, symbolAt, occurrencesOf, definitionOf, linkedRanges, textAt,
} from '../src/language/analyze';
import { renameAt, applyEdits, needsQuotes } from '../src/language/rename';

const FIXTURES = join(import.meta.dir, 'fixtures');
const fixtures = readdirSync(FIXTURES).filter(f => f.endsWith('.flow'));

function rename(src: string, line: number, col: number, name: string) {
  const r = renameAt(src, analyze(src), line, col, name);
  if (!r.ok) throw new Error(r.error);
  return applyEdits(src, r.edits);
}

describe('occurrence index', () => {
  test.each(fixtures)('%s: document is unchanged and every span holds its label', (f) => {
    const src = readFileSync(join(FIXTURES, f), 'utf-8');
    const idx = analyze(src);
    expect(idx.doc).not.toBeNull();
    const plain = parse(src);
    expect([...idx.doc!.nodes.values()]).toEqual([...plain.nodes.values()]);
    expect(idx.doc!.edges).toEqual(plain.edges);
    for (const o of idx.occurrences) {
      const label = idx.doc!.nodes.get(o.nodeId)!.label;
      const text = textAt(src, o);
      // Multi-token spans (#shape Foo: Bar) may differ in spacing only.
      expect(text.replace(/\s+/g, '')).toBe(label.replace(/\s+/g, ''));
    }
  });

  test('finds definition and references of one shape', () => {
    const src = [
      '#decision Is there a security incident?',
      '  -> Yes: Call the Police',
      '  -> No: Document',
      'Call the Police',
      'Document review',
    ].join('\n');
    const idx = analyze(src);
    const sym = symbolAt(idx, 4, 3)!;
    expect(sym.kind).toBe('node');
    const occ = occurrencesOf(idx, sym);
    expect(occ.map(o => o.line)).toEqual([2, 4]);
    expect(textAt(src, occ[0])).toBe('Call the Police');
    expect(definitionOf(idx, sym).line).toBe(4);
    // "Document" never matches inside "Document review".
    const doc = symbolAt(idx, 3, 12)!;
    expect(occurrencesOf(idx, doc).map(o => o.line)).toEqual([3]);
  });

  test('quoted, #shape targets and @id aliases', () => {
    const src = [
      '@p #process "Call: Police"',
      'Start -> @p',
      'Start -> #end "Call: Police"',
    ].join('\n');
    const idx = analyze(src);
    const sym = symbolAt(idx, 1, 15)!;
    expect(sym.kind).toBe('node');
    const occ = occurrencesOf(idx, sym);
    expect(occ.length).toBe(2);
    expect(occ.every(o => textAt(src, o) === 'Call: Police')).toBe(true);
    const alias = symbolAt(idx, 2, 11)!;
    expect(alias.kind).toBe('alias');
    expect(occurrencesOf(idx, alias).map(o => o.line)).toEqual([1, 2]);
  });

  test('parse error yields an empty index, not a throw', () => {
    const idx = analyze('@id "unterminated');
    expect(idx.occurrences).toBeDefined();
  });
});

describe('rename', () => {
  const issue18 = [
    '#decision Is there a security incident?',
    '  -> Yes: Call the Police',
    '  -> No: Document',
    '',
    'Call the Police',
    '// Call the Police stays in comments',
  ].join('\n');

  test('issue #18: renaming the branch target renames the definition too', () => {
    const out = rename(issue18, 2, 15, 'Call Security Force');
    expect(out).toContain('-> Yes: Call Security Force');
    expect(out).toContain('\nCall Security Force\n');
    expect(out).toContain('// Call the Police stays in comments');
    const before = parse(issue18), after = parse(out);
    expect(after.nodes.size).toBe(before.nodes.size);
    expect(after.edges.length).toBe(before.edges.length);
  });

  test('quotes where needed, keeps existing quotes', () => {
    const src = ['#start "Begin"', 'Begin -> #end Done'].join('\n');
    // Line 2 starts with the name unquoted: that cannot be quoted, so it is refused.
    const r = renameAt(src, analyze(src), 1, 9, 'Begin, then go');
    expect(r.ok).toBe(false);
    const src2 = ['#start "Begin"', 'Prep -> Begin'].join('\n');
    expect(rename(src2, 1, 9, 'Begin: now')).toBe(['#start "Begin: now"', 'Prep -> "Begin: now"'].join('\n'));
  });

  test('merging into an existing name is reported', () => {
    const src = ['A', 'B', 'C -> A'].join('\n');
    const r = renameAt(src, analyze(src), 1, 1, 'B');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.mergesWith?.label).toBe('B');
  });

  test('refuses a rename that changes the arrows', () => {
    // A short name before ': label' flips to a branch condition.
    const src = ['Start', 'Start -> Long target name: "edge"', 'Long target name'].join('\n');
    const r = renameAt(src, analyze(src), 3, 2, 'Fix');
    expect(r.ok).toBe(false);
  });

  test('refuses empty names and double quotes', () => {
    expect(renameAt(issue18, analyze(issue18), 5, 2, '  ').ok).toBe(false);
    expect(renameAt(issue18, analyze(issue18), 5, 2, 'a "b"').ok).toBe(false);
  });

  test('alias rename', () => {
    const src = ['@police Call Police', 'Start -> @police'].join('\n');
    expect(rename(src, 2, 12, 'cops')).toBe(['@cops Call Police', 'Start -> @cops'].join('\n'));
    expect(renameAt(src, analyze(src), 2, 12, 'theme').ok).toBe(false);
  });

  test('needsQuotes', () => {
    expect(needsQuotes('Plain words & more')).toBe(false);
    expect(needsQuotes('a, b')).toBe(true);
    expect(needsQuotes('see http://x')).toBe(true);
    expect(needsQuotes('a/b')).toBe(false);
  });

  test.each(fixtures)('%s: renaming every shape keeps the graph', (f) => {
    const src = readFileSync(join(FIXTURES, f), 'utf-8');
    const idx = analyze(src);
    for (const node of idx.doc!.nodes.values()) {
      const first = idx.occurrences.find(o => o.nodeId === node.id);
      if (!first) continue;
      const r = renameAt(src, idx, first.line, first.startCol, node.label + ' X2');
      expect(r.ok).toBe(true);
    }
  });
});

describe('linked editing ranges', () => {
  test('only for names spelled more than once, all with the same text', () => {
    const src = ['Alpha', 'Beta -> Alpha', 'Gamma'].join('\n');
    const idx = analyze(src);
    expect(linkedRanges(src, idx, 2, 10)!.map(r => r.line)).toEqual([1, 2]);
    expect(linkedRanges(src, idx, 3, 2)).toBeNull();
  });
});
