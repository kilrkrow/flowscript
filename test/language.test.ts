import { describe, test, expect } from 'bun:test';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { parse } from '../src/parser/parser';
import {
  analyze, symbolAt, occurrencesOf, definitionOf, linkedRanges, textAt,
} from '../src/language/analyze';
import { renameAt, applyEdits, needsQuotes } from '../src/language/rename';
import { completionContext, completionCandidates } from '../src/language/complete';
import { diagnose, nearDuplicate } from '../src/language/diagnostics';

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
    // (A quoted label stays a label since #68; an unquoted one still flips.)
    const src = ['Start', 'Start -> Long target name: edge', 'Long target name'].join('\n');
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
      // A name that needs quotes cannot be renamed where it starts a plain
      // line: the rename refuses and says why (the cber-* samples have commas).
      if (!r.ok && needsQuotes(node.label)) {
        expect(r.error).toContain('where quotes are not allowed');
        continue;
      }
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

describe('autocomplete', () => {
  const src = [
    '#start Start',
    '#decision Is there a security incident?',
    "  -> Yes: Call the Police",
    '  -> No: Document',
    'Call the Police',
    '',
  ].join('\n');
  const idx = analyze(src);
  const ctxAt = (text: string) => {
    const s = src.replace(/\n$/, '\n' + text);
    return { s, ctx: completionContext(s, 6, text.length + 1) };
  };

  test('after an arrow: shape names, conditions, keywords', () => {
    const { s, ctx } = ctxAt('Document -> Ca');
    expect(ctx?.kind).toBe('node-name');
    expect(ctx?.startCol).toBe(13);
    const labels = completionCandidates(s, analyze(s), 6, 15, ctx!).map(c => c.label);
    expect(labels).toContain('Call the Police');
    expect(labels).toContain("'Yes'");
    expect(labels).not.toContain("'yes'");
  });

  test('after a condition the target is a name', () => {
    expect(ctxAt("  -> 'no' Cal").ctx).toMatchObject({ kind: 'node-name', conditionAllowed: false });
    expect(ctxAt('  -> no: Cal').ctx).toMatchObject({ kind: 'node-name', conditionAllowed: false });
  });

  test('keywords, directives, values, aliases', () => {
    expect(ctxAt('#dec').ctx?.kind).toBe('shape-keyword');
    expect(ctxAt('A -> #e').ctx?.kind).toBe('shape-keyword');
    expect(ctxAt('@th').ctx?.kind).toBe('directive');
    const v = ctxAt('@theme c');
    expect(v.ctx).toMatchObject({ kind: 'directive-value', key: 'theme' });
    expect(completionCandidates(v.s, idx, 6, 9, v.ctx!).map(c => c.label)).toContain('clean');
    expect(ctxAt('A -> @po').ctx?.kind).toBe('alias');
  });

  test('nothing inside comments, frontmatter or style blocks', () => {
    expect(ctxAt('// -> Ca').ctx).toBeNull();
    expect(ctxAt('A { fill: re').ctx).toBeNull();
    expect(completionContext('---\ntitle: x\n---\n', 2, 9)).toBeNull();   // in a value
  });

  test('title snippet (#72): "---" on line 1 inserts the whole block at the top', () => {
    const src = '--\n#start A';
    const ctx = completionContext(src, 1, 3)!;
    expect(ctx.kind).toBe('title-snippet');
    const [c] = completionCandidates(src, analyze(src), 1, 3, ctx);
    expect(c.label).toBe('Title');
    expect(c.insertText).toBe('');
    expect(c.titleBlock).toEqual({
      line: 1, col: 1,
      snippet: '---\ntitle: ${1:Title}\nsubtitle: ${2:Subtitle}\nauthor: ${3:Author}\n---\n',
    });
  });

  test('title snippet (#72): typing "tit" anywhere offers it first, with node names after', () => {
    const src = '#start A\n  Step\n  tit';
    const ctx = completionContext(src, 3, 6)!;
    expect(ctx).toMatchObject({ kind: 'line-start', titleSnippet: true, startCol: 3 });
    const labels = completionCandidates(src, analyze(src), 3, 6, ctx).map(c => c.label);
    expect(labels[0]).toBe('Title');
    expect(labels).toContain('Step');
    expect(completionContext(src.replace('tit', 'ti'), 3, 5)!.titleSnippet).toBeUndefined();
    expect(completionContext(src.replace('tit', 'Tidy'), 3, 7)!.titleSnippet).toBeUndefined();
  });

  test('title snippet (#72): an existing --- block gets only its missing keys', () => {
    const src = '---\ntitle: Mine\n---\n#start A\ntitl';
    const ctx = completionContext(src, 5, 5)!;
    const [c] = completionCandidates(src, analyze(src), 5, 5, ctx);
    expect(c.titleBlock).toEqual({ line: 2, col: 1, snippet: 'subtitle: ${1:Subtitle}\nauthor: ${2:Author}\n' });
    const full = '---\ntitle: a\nsubtitle: b\nauthor: c\n---\ntitl';
    const ctx2 = completionContext(full, 6, 5)!;
    expect(completionCandidates(full, analyze(full), 6, 5, ctx2).find(x => x.titleBlock)).toBeUndefined();
  });

  test('title snippet (#72): inside the --- block, only the missing title keys are suggested', () => {
    const src = '---\ntitle: Mine\nsu\n---\n#start A';
    const ctx = completionContext(src, 3, 3)!;
    expect(ctx.kind).toBe('frontmatter-key');
    const c = completionCandidates(src, analyze(src), 3, 3, ctx);
    expect(c.map(x => x.label)).toEqual(['subtitle', 'author']);
    expect(c[0].insertText).toBe('subtitle: ');
  });

  test('names that need quotes are inserted quoted', () => {
    const s2 = '#process "Fix: retry"\nStart -> ';
    const ctx = completionContext(s2, 2, 10)!;
    const c = completionCandidates(s2, analyze(s2), 2, 10, ctx).find(x => x.label === 'Fix: retry');
    expect(c?.insertText).toBe('"Fix: retry"');
  });
});

describe('hints', () => {
  test('near-duplicate names get a warning with a fix', () => {
    const src = ['Call the Police', 'Start -> Call the police', 'Start -> Call the Police'].join('\n');
    const d = diagnose(analyze(src)).filter(x => x.severity === 'warning');
    expect(d.length).toBe(1);
    expect(d[0].range.line).toBe(2);
    expect(d[0].fix?.text).toBe('Call the Police');
  });
  test('nearDuplicate', () => {
    expect(nearDuplicate('Document', 'document')).toBe(true);
    expect(nearDuplicate('Review report', 'Review reports')).toBe(true);
    expect(nearDuplicate('Yes', 'No')).toBe(false);
    expect(nearDuplicate('Call the Police', 'Call Security Force')).toBe(false);
  });
  test('issue #18: the orphaned shape is flagged', () => {
    const src = [
      '#decision Is there a security incident?',
      '  -> Yes: Call Security Force',
      '  -> No: Document',
      'Call the Police',
    ].join('\n');
    const info = diagnose(analyze(src)).filter(x => x.severity === 'info');
    expect(info.map(i => i.message).join()).toContain('Call the Police');
  });
});
