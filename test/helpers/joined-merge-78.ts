/**
 * A6 tidy merges: when two edges into one target share a side, one keeps the
 * arrow and the other stops where it meets that line (a T-join, marked
 * noArrow). The joined edge's last segment meets the trunk sideways, so the
 * route invariants report "last segment arrives from inside its target".
 *
 * This allows exactly that case and nothing else: the violation must be that
 * message for an edge that is a no-arrow join, and that edge must end on the
 * line of another edge, with an arrow, into the same target.
 */

import type { FlowDocument } from '../../src/parser/ast.js';
import type { RouteResult } from '../../src/layout/router.js';
import { findRoute } from '../../src/layout/router.js';
import { edgeName } from './route-invariants.js';

type Pt = { x: number; y: number };

function endsOn(p: Pt[], line: Pt[]): boolean {
  const q = p[p.length - 1];
  return line.some((b, i) => {
    if (i === 0) return false;
    const a = line[i - 1];
    return Math.abs(a.x - b.x) < 0.5
      ? Math.abs(q.x - a.x) < 0.5 && q.y >= Math.min(a.y, b.y) - 0.5 && q.y <= Math.max(a.y, b.y) + 0.5
      : Math.abs(q.y - a.y) < 0.5 && q.x >= Math.min(a.x, b.x) - 0.5 && q.x <= Math.max(a.x, b.x) + 0.5;
  });
}

export function joinedMergeArrival(doc: FlowDocument, routes: Map<string, RouteResult>, v: string): boolean {
  if (!v.endsWith(': last segment arrives from inside its target')) return false;
  return doc.edges.some(e => {
    const r = findRoute(routes, doc, e);
    if (!r?.noArrow || !r.waypoints) return false;
    if (v !== `${edgeName(doc, e.from, e.to, e.condition)}: last segment arrives from inside its target`) return false;
    return doc.edges.some(o => {
      if (o === e || o.to !== e.to) return false;
      const ro = findRoute(routes, doc, o);
      return !!ro?.waypoints && !ro.noArrow && endsOn(r.waypoints!, ro.waypoints);
    });
  });
}
