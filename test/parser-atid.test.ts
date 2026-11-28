/**
 * Regression tests for issue #46:
 * an @id that leads a line must resolve to the node that id was
 * declared on, instead of minting a new node named after the id.
 *
 * A reverse edge from implicit chaining may remain; that is issue #45
 * and is out of scope. Tests assert that required edges exist, not
 * an exact edge count.
 */

import { describe, it, expect } from 'bun:test';
import { parse } from '../src/index.js';
import type { FlowDocument } from '../src/parser/ast.js';

function nodesOf(doc: FlowDocument): { label: string; shape: string }[] {
  return [...doc.nodes.values()].map(n => ({ label: n.label, shape: n.shape }));
}

function hasEdge(doc: FlowDocument, fromLabel: string, toLabel: string): boolean {
  const labelOf = (id: string) => doc.nodes.get(id)?.label;
  return doc.edges.some(e => labelOf(e.from) === fromLabel && labelOf(e.to) === toLabel);
}

const REPRO = `@root #data Obsidian vault
@dv #process Dataview
@root -> @dv`;

describe('parser @id line source (issue #46)', () => {
  it('top-level @id source resolves to the declared node, no phantom', () => {
    const doc = parse(REPRO);
    expect(nodesOf(doc)).toEqual([
      { label: 'Obsidian vault', shape: 'data' },
      { label: 'Dataview', shape: 'process' },
    ]);
    expect(hasEdge(doc, 'Obsidian vault', 'Dataview')).toBe(true);
    // A reverse Dataview -> Obsidian vault edge may remain (issue #45).
  });

  it('the same inside a #group', () => {
    const doc = parse(`#group Hub
  @root #data Obsidian vault
  @dv #process Dataview
  @root -> @dv`);
    expect(nodesOf(doc)).toEqual([
      { label: 'Obsidian vault', shape: 'data' },
      { label: 'Dataview', shape: 'process' },
    ]);
    expect(hasEdge(doc, 'Obsidian vault', 'Dataview')).toBe(true);
  });

  it('the same inside a #lane', () => {
    const doc = parse(`#lane Hub
  @root #data Obsidian vault
  @dv #process Dataview
  @root -> @dv`);
    expect(nodesOf(doc)).toEqual([
      { label: 'Obsidian vault', shape: 'data' },
      { label: 'Dataview', shape: 'process' },
    ]);
    expect(hasEdge(doc, 'Obsidian vault', 'Dataview')).toBe(true);
  });

  it('id used as source with a following inline target list', () => {
    const doc = parse(`@hub #process Hub
@a #process Alpha
@b #process Bravo
@hub -> @a, -> @b`);
    const labels = nodesOf(doc).map(n => n.label);
    expect(labels).toContain('Hub');
    expect(labels).toContain('Alpha');
    expect(labels).toContain('Bravo');
    expect(labels).not.toContain('hub');
    expect(doc.nodes.size).toBe(3);
    expect(hasEdge(doc, 'Hub', 'Alpha')).toBe(true);
    expect(hasEdge(doc, 'Hub', 'Bravo')).toBe(true);
  });

  it('undeclared @id line still creates a node named after the id', () => {
    const doc = parse('@unknown');
    expect(nodesOf(doc)).toEqual([{ label: 'unknown', shape: 'process' }]);
  });

  it('redeclaration with a label still declares a new node', () => {
    const doc = parse(`@root #data Obsidian vault
@root #data New label`);
    expect(nodesOf(doc)).toEqual([
      { label: 'Obsidian vault', shape: 'data' },
      { label: 'New label', shape: 'data' },
    ]);
  });
});
