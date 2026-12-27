/**
 * Shape-aware ports under layout engine v2 (the default).
 *
 * v2 asks getPortForNodeShape for the centre port of each side, so the
 * #io / #manual silhouette ports from shape-ports.ts must show up in v2
 * routes without any engine change. Each case checks that every route end
 * on an #io or #manual node lies on the drawn outline, and that side ports
 * on #manual sit on the slanted sides rather than on the bounding box.
 */

import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from '../src/parser/parser.js';
import { layoutDocument } from '../src/layout/dagre-layout.js';
import { routeEdges, findRoute } from '../src/layout/router.js';
import { isV2 } from '../src/layout/v2/engine.js';
import { ioVertices, manualVertices, distanceToPolygon, type Pt } from '../src/render/shapes/geometry.js';
import type { FlowNode } from '../src/parser/ast.js';

const TOLERANCE = 1.0;

function outline(n: FlowNode): Pt[] {
  const cx = n.x ?? 0, cy = n.y ?? 0, w = n.width ?? 180, h = n.height ?? 44;
  return n.shape === 'io' ? ioVertices(cx, cy, w, h) : manualVertices(cx, cy, w, h);
}

interface Contact { node: FlowNode; p: Pt; role: 'exit' | 'entry' }

function v2Contacts(source: string): Contact[] {
  const doc = parse(source);
  expect(isV2(doc)).toBe(true);
  layoutDocument(doc);
  const routes = routeEdges(doc);
  const out: Contact[] = [];
  for (const e of doc.edges) {
    const r = findRoute(routes, doc, e);
    if (!r?.waypoints || r.waypoints.length < 2) continue;
    const from = doc.nodes.get(e.from)!;
    const to = doc.nodes.get(e.to)!;
    if (from.shape === 'io' || from.shape === 'manual') out.push({ node: from, p: r.waypoints[0], role: 'exit' });
    // A v2 T-join (noArrow) ends on the trunk line, not on the target shape.
    if ((to.shape === 'io' || to.shape === 'manual') && !r.noArrow) {
      out.push({ node: to, p: r.waypoints[r.waypoints.length - 1], role: 'entry' });
    }
  }
  return out;
}

const golden = readFileSync(join(import.meta.dir, 'fixtures', 'shape-ports', 'shape-ports-golden.flow'), 'utf8');

const CASES: Record<string, string> = {
  'golden gallery (TB)': golden,
  'golden gallery (LR)': '@direction LR\n' + golden,
  'golden gallery (RL)': '@direction RL\n' + golden,
  'golden gallery (BT)': '@direction BT\n' + golden,
  'manual, left to right': '@direction LR\n#manual Do the step\n#process Next\nDo the step -> Next\n#process Before -> Do the step\n',
  'manual with a retry loop': '#manual Step\n#process A -> Step\nStep -> #process B\nB ~> Step\n',
  'io, left to right': '@direction LR\n#io Read card\n#process A -> Read card\nRead card -> #process B\n',
  'psim-groups': readFileSync(join(import.meta.dir, 'fixtures', 'psim-groups.flow'), 'utf8'),
  'security-sop': readFileSync(join(import.meta.dir, 'fixtures', 'security-sop.flow'), 'utf8'),
};

describe('shape ports under layout v2', () => {
  for (const [name, source] of Object.entries(CASES)) {
    it(`${name}: every #io / #manual contact lies within ${TOLERANCE}px of the outline`, () => {
      const contacts = v2Contacts(source);
      expect(contacts.length).toBeGreaterThan(0);
      for (const c of contacts) {
        expect(distanceToPolygon(c.p, outline(c.node))).toBeLessThan(TOLERANCE);
      }
    });
  }

  it('manual, left to right: side ports sit on the slanted sides, inset from the bounding box', () => {
    const contacts = v2Contacts(CASES['manual, left to right']);
    const side = contacts.filter(c => Math.abs(c.p.y - (c.node.y ?? 0)) < 1);
    expect(side.length).toBe(2);
    for (const c of side) {
      const inset = (c.node.width ?? 180) / 2 - Math.abs(c.p.x - (c.node.x ?? 0));
      expect(inset).toBeGreaterThan(4);
    }
  });

  it('manual with a retry loop: the loop enters on the slanted west side', () => {
    const contacts = v2Contacts(CASES['manual with a retry loop']);
    const west = contacts.filter(c => c.role === 'entry' && c.p.x < (c.node.x ?? 0));
    expect(west.length).toBeGreaterThan(0);
    for (const c of west) {
      const inset = (c.node.width ?? 180) / 2 - ((c.node.x ?? 0) - c.p.x);
      expect(inset).toBeGreaterThan(4);
    }
  });
});
