/**
 * Issue #45: a shaped (#data, #decision, …) or @id line with an inline
 * arrow must not chain its own arrow target back into itself, and must
 * keep the edge from the previous line's node. Same for a plain text line
 * that declares a new node with an arrow (`A -> B`).
 */

import { describe, it, expect } from 'bun:test';
import { parse } from '../src/index.js';

function edges(src: string): string[] {
  const doc = parse(src);
  return doc.edges.map(e => `${doc.nodes.get(e.from)!.label}->${doc.nodes.get(e.to)!.label}`).sort();
}

describe('repeating a source node (#45)', () => {
  it('issue repro: fan-out written one line per spoke', () => {
    expect(edges('#data Root -> X\nRoot -> Y')).toEqual(['Root->X', 'Root->Y']);
  });

  it('blank line between spokes', () => {
    expect(edges('#data Root -> X\n\nRoot -> Y')).toEqual(['Root->X', 'Root->Y']);
  });

  it('three spokes', () => {
    expect(edges('#data Root -> X\nRoot -> Y\nRoot -> Z')).toEqual(['Root->X', 'Root->Y', 'Root->Z']);
  });

  it('a single shaped line with an arrow adds no reverse edge', () => {
    expect(edges('#data Root -> X')).toEqual(['Root->X']);
  });

  it('@id line with an arrow adds no reverse edge', () => {
    expect(edges('@r Root -> X\nRoot -> Y')).toEqual(['Root->X', 'Root->Y']);
  });

  it('keeps the chain edge from the previous line', () => {
    expect(edges('Begin\n#data Root -> X')).toEqual(['Begin->Root', 'Root->X']);
    expect(edges('Begin\n@r #data Root -> X')).toEqual(['Begin->Root', 'Root->X']);
  });

  it('a shaped line that re-references a node to add its own edge is not a step', () => {
    // Without the rule, Next would chain back into Root (Next->Root).
    expect(edges('#data Root -> X\nNext\n#data Root -> Y')).toEqual(['Root->Next', 'Root->X', 'Root->Y']);
  });

  it('a plain text line with an arrow adds no reverse edge', () => {
    expect(edges('A -> B')).toEqual(['A->B']);
    expect(edges('Begin\nA -> B')).toEqual(['A->B', 'Begin->A']);
  });

  it('unchanged: shaped line without an arrow still chains', () => {
    expect(edges('A\n#data B\nC')).toEqual(['A->B', 'B->C']);
  });
});
