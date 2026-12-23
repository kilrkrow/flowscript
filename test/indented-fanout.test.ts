/**
 * Issue #43: indented `->` lines fan out from their parent whatever its
 * shape, not only under #decision.
 */

import { describe, it, expect } from 'bun:test';
import { parse } from '../src/index.js';

function edges(src: string): string[] {
  const doc = parse(src);
  return doc.edges
    .map(e => `${doc.nodes.get(e.from)!.label}->${doc.nodes.get(e.to)!.label}${e.label ? `:${e.label}` : ''}`)
    .sort();
}

describe('indented -> fans out under any node (#43)', () => {
  it('issue repro: #data hub', () => {
    expect(edges('#data Root\n  -> X\n  -> Y\n  -> Z')).toEqual(['Root->X', 'Root->Y', 'Root->Z']);
  });

  it('plain process node', () => {
    expect(edges('Hub\n  -> X\n  -> Y')).toEqual(['Hub->X', 'Hub->Y']);
  });

  it('@id node', () => {
    expect(edges('@h Hub\n  -> X\n  -> Y')).toEqual(['Hub->X', 'Hub->Y']);
  });

  it('keeps the chain edge into the hub, and ends the chain after it', () => {
    expect(edges('Begin\nHub\n  -> X\n  -> Y\nAfter')).toEqual(['Begin->Hub', 'Hub->X', 'Hub->Y']);
  });

  it('edge labels, shaped targets and @id targets', () => {
    expect(edges('@d #data Store\nHub\n  -> Archive Storage: "copy"\n  -> #end Done\n  -> @d')).toEqual([
      'Hub->Archive Storage:copy', 'Hub->Done', 'Hub->Store', 'Store->Hub',
    ]);
  });

  it('a comment line between arrows does not end the fan-out', () => {
    expect(edges('Hub\n  -> X\n  // note\n  -> Y')).toEqual(['Hub->X', 'Hub->Y']);
  });

  it('inside a group', () => {
    expect(edges('#group G\n  A\n  #data B\n    -> X\n    -> Y')).toEqual(['A->B', 'B->X', 'B->Y']);
  });

  it('an inline arrow plus indented arrows all leave the same node', () => {
    expect(edges('A -> B\n  -> C')).toEqual(['A->B', 'A->C']);
  });

  it('unchanged: decision branches', () => {
    const doc = parse('#decision Ok?\n  -> yes: X\n  -> no: Y');
    expect(doc.edges.map(e => e.condition)).toEqual(['yes', 'no']);
  });
});
