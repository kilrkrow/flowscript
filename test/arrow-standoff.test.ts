/**
 * Arrowheads need a straight run before they meet a box. With a short final
 * leg the rounded bend runs into the arrowhead, so the line seems to attach
 * at the arrowhead's corner (kilrkrow, Dec 18, on the generate page's samples).
 * Also: a `#end` node closes the implicit chain, so the next line does not
 * become a phantom step after the end.
 */

import { describe, it, expect } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parse } from '../src/parser/parser.js';
import { layoutDocument } from '../src/layout/dagre-layout.js';
import { routeEdges } from '../src/layout/router.js';
import { isV2 } from '../src/layout/v2/engine.js';
import { jsonToFlow, type JsonGraph } from '../src/compiler/json-to-flow.js';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
// Arrowhead (15px) + bend radius (8px) + a few px of straight line.
const MIN_FINAL_LEG = 28;

// The "Equipment checkout" sample from the generate page.
const EQUIPMENT: JsonGraph = {
  nodes: [
    { id: 'n1', label: 'Equipment requested', shape: 'start' },
    { id: 'n2', label: 'Borrower approved?', shape: 'decision' },
    { id: 'n3', label: 'Refer to manager', shape: 'process' },
    { id: 'n4', label: 'Record asset and return time', shape: 'io' },
    { id: 'n5', label: 'Equipment returned', shape: 'process' },
    { id: 'n6', label: 'Damaged?', shape: 'decision' },
    { id: 'n7', label: 'Raise repair ticket', shape: 'process' },
    { id: 'n8', label: 'Close checkout record', shape: 'process' },
    { id: 'n9', label: 'Request refused', shape: 'end' },
    { id: 'n10', label: 'Checkout closed', shape: 'end' },
  ],
  edges: [
    { from: 'n1', to: 'n2' },
    { from: 'n2', to: 'n4', condition: 'yes' },
    { from: 'n2', to: 'n3', condition: 'no' },
    { from: 'n3', to: 'n9' },
    { from: 'n4', to: 'n5' },
    { from: 'n5', to: 'n6' },
    { from: 'n6', to: 'n7', condition: 'yes' },
    { from: 'n6', to: 'n8', condition: 'no' },
    { from: 'n7', to: 'n8' },
    { from: 'n8', to: 'n10' },
  ],
};

function shortFinalLegs(src: string): string[] {
  const doc = parse(src);
  doc.directives = doc.directives.filter(d => d.key !== 'engine');
  doc.directives.push({ key: 'engine', value: 'v2' });
  layoutDocument(doc);
  if (!isV2(doc)) return [];
  const bad: string[] = [];
  for (const [key, r] of routeEdges(doc)) {
    const w = r.waypoints;
    if (r.noArrow || !w || w.length < 3) continue;
    const a = w[w.length - 2], b = w[w.length - 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < MIN_FINAL_LEG) bad.push(`${key}: ${len.toFixed(1)}px`);
  }
  return bad;
}

describe('arrow standoff (engine v2)', () => {
  it('Equipment checkout sample: no short final leg', () => {
    expect(shortFinalLegs(jsonToFlow(EQUIPMENT))).toEqual([]);
  });

  for (const f of readdirSync(FIXTURES).filter(f => f.endsWith('.flow'))) {
    it(`${f}: every bent edge ends with a straight run of ${MIN_FINAL_LEG}px+`, () => {
      expect(shortFinalLegs(readFileSync(join(FIXTURES, f), 'utf8'))).toEqual([]);
    });
  }
});

describe('#end closes the implicit chain', () => {
  it('the line after an end node is not chained to it', () => {
    const doc = parse('#start A\nB\n#end Done\nC\n#end Also done\n');
    const label = (id: string) => doc.nodes.get(id)!.label;
    const edges = doc.edges.map(e => `${label(e.from)}->${label(e.to)}`);
    expect(edges).toContain('A->B');
    expect(edges).toContain('B->Done');
    expect(edges).not.toContain('Done->C');
    expect(edges).toContain('C->Also done');
  });

  it('jsonToFlow output adds no edges beyond the graph', () => {
    const doc = parse(jsonToFlow(EQUIPMENT));
    expect(doc.edges.length).toBe(EQUIPMENT.edges.length);
  });
});
