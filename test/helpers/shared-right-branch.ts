
import type { FlowDocument } from '../../src/parser/ast.js';
import type { RouteResult } from '../../src/layout/router.js';
import { findRoute } from '../../src/layout/router.js';
import { getDirection } from '../../src/parser/ast.js';
import { getPortForNodeShape } from '../../src/layout/shape-ports.js';
import { routedEdges, type RoutedEdge } from './route-invariants.js';

type Pt = { x: number; y: number };

const onSeg = (p: Pt, a: Pt, b: Pt) =>
  Math.abs(a.x - b.x) < 0.5
    ? Math.abs(p.x - a.x) < 0.5 && p.y >= Math.min(a.y, b.y) - 0.5 && p.y <= Math.max(a.y, b.y) + 0.5
    : Math.abs(a.y - b.y) < 0.5 && Math.abs(p.y - a.y) < 0.5 && p.x >= Math.min(a.x, b.x) - 0.5 && p.x <= Math.max(a.x, b.x) + 0.5;
const onPath = (p: Pt, pts: Pt[]) => pts.some((q, i) => i > 0 && onSeg(p, pts[i - 1], q));

/**
 * A4 exception (issue #78): in a TB diagram, a decision with three or more
 * forward branches sends the first down and the rest out of its East tip on
 * one shared horizontal line; each then drops to its own box. Returns true
 * when edges a and b are two such branches of the same decision.
 */
export function sharedRightBranch(doc: FlowDocument, routes: Map<string, RouteResult>, a: RoutedEdge, b: RoutedEdge): boolean {
  if (getDirection(doc) !== 'TB' || a.from !== b.from) return false;
  const d = doc.nodes.get(a.from)!;
  if (d.shape !== 'decision') return false;
  if (doc.edges.filter(e => e.from === d.id && e.to !== d.id).length < 3) return false;
  // A diamond's East tip sits inside its bounding box.
  const tipX = getPortForNodeShape(d, 'E').x;
  const leavesEast = (e: RoutedEdge) => Math.abs(e.wp[0].x - tipX) <= 1.5 && Math.abs(e.wp[0].y - d.y!) <= 1.5;
  if (!leavesEast(a) || !leavesEast(b)) return false;
  // Both run along the same horizontal line out of the tip.
  if (a.wp.length < 2 || b.wp.length < 2 || Math.abs(a.wp[1].y - a.wp[0].y) > 0.5 || Math.abs(b.wp[1].y - b.wp[0].y) > 0.5) return false;
  return onPath(a.wp[1], b.wp) || onPath(b.wp[1], a.wp);
}

/** True when the violation text names exactly the pair a, b (shared port or trunk). */
export function namesPair(v: string, a: RoutedEdge, b: RoutedEdge): boolean {
  return (v.includes(`${a.name} and ${b.name}`) || v.includes(`${b.name} and ${a.name}`)) && /share a (port|trunk)/.test(v);
}

export function routed(doc: FlowDocument, routes: Map<string, RouteResult>): RoutedEdge[] {
  return routedEdges(doc, routes);
}
export { findRoute };
