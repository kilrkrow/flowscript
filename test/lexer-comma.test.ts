/**
 * Tests for grammatical vs label commas (issue #44).
 *
 * A comma is a COMMA token only inside a { ... } style block, or when
 * the next non-space characters after it are -> or ~>. Anywhere else
 * it is ordinary label text.
 *
 * Hostile inputs use the 500 ms timeout from test/parser-freeze.test.ts.
 */

import { describe, it, expect } from 'bun:test';
import { parse, render } from '../src/index.js';
import { tokenize } from '../src/parser/lexer.js';
import type { FlowDocument } from '../src/parser/ast.js';

const TIMEOUT = 500;

function nodeList(doc: FlowDocument): { label: string; shape: string }[] {
  return [...doc.nodes.values()].map(n => ({ label: n.label, shape: n.shape }));
}

function edgePairs(doc: FlowDocument): { from: string; to: string }[] {
  return doc.edges.map(e => ({
    from: doc.nodes.get(e.from)!.label,
    to: doc.nodes.get(e.to)!.label,
  }));
}

function tokenStream(source: string): { type: string; value: string }[] {
  return tokenize(source).map(t => ({ type: t.type, value: t.value }));
}

describe('lexer comma: label text (issue #44)', () => {
  it('unquoted comma in a #note label is one note node', () => {
    const doc = parse('#note Omnisearch (installed, off)');
    expect(nodeList(doc)).toEqual([
      { label: 'Omnisearch (installed, off)', shape: 'note' },
    ]);
    expect(doc.edges).toEqual([]);
  }, { timeout: TIMEOUT });

  it('comma in a plain Dates-style label stays in the label', () => {
    const doc = parse('#process Dates: Jan 1, 2026');
    expect(nodeList(doc)).toEqual([
      { label: 'Dates: Jan 1, 2026', shape: 'process' },
    ]);
  }, { timeout: TIMEOUT });

  it('commas inside parentheses stay in the label', () => {
    const doc = parse('#note Hello (a, b, c)');
    expect(nodeList(doc)).toEqual([
      { label: 'Hello (a, b, c)', shape: 'note' },
    ]);
  }, { timeout: TIMEOUT });

  it('quoted string with a comma is unchanged', () => {
    const src = '#note "Omnisearch (installed, off)"';
    const tokens = tokenize(src);
    const str = tokens.find(t => t.type === 'STRING');
    expect(str?.value).toBe('Omnisearch (installed, off)');
    expect(tokens.filter(t => t.type === 'COMMA')).toEqual([]);
    const doc = parse(src);
    expect(nodeList(doc)).toEqual([
      { label: 'Omnisearch (installed, off)', shape: 'note' },
    ]);
  }, { timeout: TIMEOUT });

  it('trailing comma at end of line stays in the label', () => {
    const doc = parse('#note Trailing,');
    expect(nodeList(doc)).toEqual([
      { label: 'Trailing,', shape: 'note' },
    ]);
  }, { timeout: TIMEOUT });

  it('A -> X, Y, Z is one target labelled X, Y, Z (not a fan-out)', () => {
    const doc = parse('A -> X, Y, Z');
    expect(nodeList(doc)).toEqual([
      { label: 'A', shape: 'process' },
      { label: 'X, Y, Z', shape: 'process' },
    ]);
    expect(edgePairs(doc)).toContainEqual({ from: 'A', to: 'X, Y, Z' });
    expect(nodeList(doc).some(n => n.label === 'X')).toBe(false);
    expect(nodeList(doc).some(n => n.label === 'Y')).toBe(false);
    expect(nodeList(doc).some(n => n.label === 'Z')).toBe(false);
  }, { timeout: TIMEOUT });
});

describe('lexer comma: grammatical separators unchanged', () => {
  it('A -> X, -> Y, -> Z still fans out from A to X, Y and Z', () => {
    const doc = parse('A -> X, -> Y, -> Z');
    const edges = edgePairs(doc);
    expect(edges).toContainEqual({ from: 'A', to: 'X' });
    expect(edges).toContainEqual({ from: 'A', to: 'Y' });
    expect(edges).toContainEqual({ from: 'A', to: 'Z' });
    expect(nodeList(doc).map(n => n.label).sort()).toEqual(['A', 'X', 'Y', 'Z']);
  }, { timeout: TIMEOUT });

  it('A -> X, ~> Y, -> Z keeps the retry arrow after a comma', () => {
    const doc = parse('A -> X, ~> Y, -> Z');
    expect(edgePairs(doc)).toContainEqual({ from: 'A', to: 'X' });
    expect(edgePairs(doc)).toContainEqual({ from: 'A', to: 'Y' });
    expect(edgePairs(doc)).toContainEqual({ from: 'A', to: 'Z' });
    const retry = doc.edges.find(e => doc.nodes.get(e.to)!.label === 'Y');
    expect(retry?.retry).toBe(true);
  }, { timeout: TIMEOUT });

  it('decision branch -> yes: Go, -> no: Stop token stream is unchanged', () => {
    const src = '#decision Q\n  -> yes: Go, -> no: Stop';
    expect(tokenStream(src)).toEqual([
      { type: 'SHAPE_KEYWORD', value: 'decision' },
      { type: 'TEXT', value: 'Q' },
      { type: 'NEWLINE', value: '\n' },
      { type: 'INDENT', value: '  ' },
      { type: 'ARROW', value: '->' },
      { type: 'TEXT', value: 'yes' },
      { type: 'COLON', value: ':' },
      { type: 'TEXT', value: 'Go' },
      { type: 'COMMA', value: ',' },
      { type: 'ARROW', value: '->' },
      { type: 'TEXT', value: 'no' },
      { type: 'COLON', value: ':' },
      { type: 'TEXT', value: 'Stop' },
      { type: 'NEWLINE', value: '\n' },
      { type: 'EOF', value: '' },
    ]);
  }, { timeout: TIMEOUT });

  it('style block commas still parse both properties', () => {
    const src = 'A {fill: red, stroke: blue}';
    const commas = tokenize(src).filter(t => t.type === 'COMMA');
    expect(commas).toHaveLength(1);
    const doc = parse(src);
    expect(nodeList(doc)).toEqual([{ label: 'A', shape: 'process' }]);
    const node = [...doc.nodes.values()][0];
    expect(node.style).toEqual({ fill: 'red', stroke: 'blue' });
  }, { timeout: TIMEOUT });

  it('style block commas still work when the block spans lines', () => {
    const src = 'A {fill: red,\nstroke: blue}';
    const commas = tokenize(src).filter(t => t.type === 'COMMA');
    expect(commas).toHaveLength(1);
    const doc = parse(src);
    const node = [...doc.nodes.values()][0];
    expect(node.style).toEqual({ fill: 'red', stroke: 'blue' });
  }, { timeout: TIMEOUT });
});

describe('lexer comma: hostile inputs do not hang', () => {
  it('// after a comma is a comment and does not hang', () => {
    const doc = parse('#start foo, // comment');
    expect(nodeList(doc)).toEqual([{ label: 'foo,', shape: 'start' }]);
    const comment = tokenize('#start foo, // comment').find(t => t.type === 'COMMENT');
    expect(comment?.value).toBe('comment');
  }, { timeout: TIMEOUT });

  it('a comma at column 0 does not hang', () => {
    const result = parse(',leading\n, -> Y');
    expect(result).toBeDefined();
    expect(result.nodes.size).toBeGreaterThanOrEqual(1);
  }, { timeout: TIMEOUT });

  it('a very long line of commas does not hang', () => {
    const src = '#note ' + ','.repeat(10000);
    const doc = parse(src);
    expect(nodeList(doc)).toHaveLength(1);
    expect(nodeList(doc)[0].shape).toBe('note');
    expect(nodeList(doc)[0].label.startsWith(',')).toBe(true);
    expect(nodeList(doc)[0].label.length).toBe(10000);
  }, { timeout: TIMEOUT });
});

describe('lexer comma: live render', () => {
  it('render() of the issue repro is one box with the full label', () => {
    const svg = render('#note Omnisearch (installed, off)');
    const nodeGroups = svg.match(/class="fs-node"/g) ?? [];
    expect(nodeGroups).toHaveLength(1);
    // Long labels may wrap across tspans inside the one box.
    const labelMatch = svg.match(/class="fs-label">([\s\S]*?)<\/text>/);
    expect(labelMatch).toBeTruthy();
    const labelText = labelMatch![1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    expect(labelText).toBe('Omnisearch (installed, off)');
    expect(svg).not.toContain('data-shape="process"');
  }, { timeout: TIMEOUT });
});
