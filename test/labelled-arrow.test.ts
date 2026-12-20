/**
 * Issue #68: `A -> Target: "label"` is a labelled edge even when Target is
 * short and not declared yet. The legacy `-> yes: Target` condition form and
 * the quoted `-> 'yes' Target` form are unchanged.
 */

import { describe, it, expect } from 'bun:test';
import { parse } from '../src/index.js';

function edges(src: string) {
  const doc = parse(src);
  return doc.edges.map(e => ({
    from: doc.nodes.get(e.from)!.label, to: doc.nodes.get(e.to)!.label,
    label: e.label, condition: e.condition,
  }));
}

describe('labelled arrow to a short, undeclared target (#68)', () => {
  it('docs example', () => {
    expect(edges('Step One -> Step Two: "with a label"')).toEqual([
      { from: 'Step One', to: 'Step Two', label: 'with a label', condition: undefined },
    ]);
  });

  it('labelled indented fan-out arrows', () => {
    expect(edges('Hub\n  -> X: "copy"\n  -> Y: "move"')).toEqual([
      { from: 'Hub', to: 'X', label: 'copy', condition: undefined },
      { from: 'Hub', to: 'Y', label: 'move', condition: undefined },
    ]);
  });

  it('unchanged: legacy condition forms', () => {
    expect(edges('A -> yes: B')).toEqual([{ from: 'A', to: 'B', label: undefined, condition: 'yes' }]);
    expect(edges('A -> yes: B: "lbl"')).toEqual([{ from: 'A', to: 'B', label: 'lbl', condition: 'yes' }]);
    expect(edges("A -> 'yes' B: \"lbl\"")).toEqual([{ from: 'A', to: 'B', label: 'lbl', condition: 'yes' }]);
  });
});
