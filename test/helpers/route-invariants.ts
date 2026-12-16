/**
 * Route invariant validator.
 *
 * Checks a routed document against the routing correctness invariants in
 * CLAUDE.md that can be verified from geometry alone:
 *
 *   1. No pierce — no segment enters another node's box (+ margin), and no
 *      segment re-enters its own source/target box after leaving it.
 *   4. No port stacking — distinct edges on one node do not share a port
 *      point (inbound edges converging on a diamond tip are allowed, since
 *      diamond ports are fixed at the tips by convention).
 *   5. All coordinates finite.
 *
 * Plus three visual checks that the invariants imply but do not name:
 *   - every segment is orthogonal;
 *   - no two edges run collinear over each other ("shared trunk");
 *   - labels do not sit inside a node or on top of an edge crossing.
 *
 * Returns human-readable violation strings, so a failing test shows the
 * offending edge directly.
 */

import type { FlowDocument, FlowNode } from '../../src/parser/ast.js';
import type { RouteResult } from '../../src/layout/router.js';
import { findRoute } from '../../src/layout/router.js';

type Pt = { x: number; y: number };
interface Box { x0: number; y0: number; x1: number; y1: number }

export const PIERCE_MARGIN = 8;
const PORT_MIN_GAP = 4;
const TRUNK_MIN_OVERLAP = 12;
const LABEL_CROSSING_CLEARANCE = 10;

function box(n: FlowNode, grow = 0): Box {
  const hw = (n.width ?? 0) / 2 + grow;
  const hh = (n.height ?? 0) / 2 + grow;
  return { x0: n.x! - hw, y0: n.y! - hh, x1: n.x! + hw, y1: n.y! + hh };
}

/** Strict interior overlap between an axis-aligned segment and a box. */
function segHitsBox(a: Pt, b: Pt, r: Box): boolean {
  const sx0 = Math.min(a.x, b.x), sx1 = Math.max(a.x, b.x);
  const sy0 = Math.min(a.y, b.y), sy1 = Math.max(a.y, b.y);
  return sx1 > r.x0 && sx0 < r.x1 && sy1 > r.y0 && sy0 < r.y1;
}

function label(doc: FlowDocument, id: string): string {
  const l = doc.nodes.get(id)?.label ?? id;
  return l.length > 28 ? l.slice(0, 26) + '…' : l;
}

export function edgeName(doc: FlowDocument, from: string, to: string, cond?: string): string {
  return `${label(doc, from)} → ${label(doc, to)}${cond ? ` [${cond}]` : ''}`;
}

export interface RoutedEdge {
  from: string;
  to: string;
  condition?: string;
  name: string;
  route: RouteResult;
  wp: Pt[];
}

export function routedEdges(doc: FlowDocument, routes: Map<string, RouteResult>): RoutedEdge[] {
  const out: RoutedEdge[] = [];
  for (const e of doc.edges) {
    if (e.from === e.to) continue; // self-loops have their own tests
    const r = findRoute(routes, doc, e);
    if (!r?.waypoints) continue;
    out.push({
      from: e.from, to: e.to, condition: e.condition,
      name: edgeName(doc, e.from, e.to, e.condition),
      route: r, wp: r.waypoints,
    });
  }
  return out;
}

/** Violations for one edge against the node set (pierce + own-node rules). */
export function edgeViolations(doc: FlowDocument, e: RoutedEdge): string[] {
  const v: string[] = [];
  const wp = e.wp;
  for (const p of wp) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      v.push(`${e.name}: non-finite waypoint`);
      return v;
    }
  }
  for (let i = 0; i < wp.length - 1; i++) {
    const a = wp[i], b = wp[i + 1];
    if (Math.abs(a.x - b.x) > 0.01 && Math.abs(a.y - b.y) > 0.01) {
      v.push(`${e.name}: segment ${i} is diagonal`);
    }
  }
  const last = wp.length - 2;
  for (const [id, n] of doc.nodes) {
    if (id === e.from || id === e.to) continue;
    const r = box(n, PIERCE_MARGIN);
    for (let i = 0; i <= last; i++) {
      if (segHitsBox(wp[i], wp[i + 1], r)) {
        v.push(`${e.name}: pierces "${label(doc, id)}"`);
        break;
      }
    }
  }
  // Own nodes: after the first segment the path must stay out of the
  // source box; before the last segment it must stay out of the target box.
  const src = doc.nodes.get(e.from)!;
  const dst = doc.nodes.get(e.to)!;
  const srcBox = box(src, -1);
  const dstBox = box(dst, -1);
  for (let i = 1; i <= last; i++) {
    if (segHitsBox(wp[i], wp[i + 1], srcBox)) {
      v.push(`${e.name}: runs back through its source`);
      break;
    }
  }
  for (let i = 0; i < last; i++) {
    if (segHitsBox(wp[i], wp[i + 1], dstBox)) {
      v.push(`${e.name}: runs through its target before entering`);
      break;
    }
  }
  // Terminal segments must leave the source outward and arrive inward.
  if (wp.length >= 2) {
    const a = wp[0], b = wp[1];
    const outward = (b.x - a.x) * (a.x - src.x!) + (b.y - a.y) * (a.y - src.y!);
    if (outward <= 0) v.push(`${e.name}: first segment heads into its source`);
    const p = wp[wp.length - 2], q = wp[wp.length - 1];
    const inward = (q.x - p.x) * (dst.x! - q.x) + (q.y - p.y) * (dst.y! - q.y);
    if (inward <= 0) v.push(`${e.name}: last segment arrives from inside its target`);
  }
  return v;
}

function portStacking(doc: FlowDocument, edges: RoutedEdge[]): string[] {
  const v: string[] = [];
  type End = { node: string; role: 'exit' | 'entry'; p: Pt; name: string };
  const ends: End[] = [];
  for (const e of edges) {
    ends.push({ node: e.from, role: 'exit', p: e.wp[0], name: e.name });
    ends.push({ node: e.to, role: 'entry', p: e.wp[e.wp.length - 1], name: e.name });
  }
  for (let i = 0; i < ends.length; i++) {
    for (let j = i + 1; j < ends.length; j++) {
      const a = ends[i], b = ends[j];
      if (a.node !== b.node || a.name === b.name) continue;
      if (Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y) >= PORT_MIN_GAP) continue;
      const isDiamond = doc.nodes.get(a.node)?.shape === 'decision';
      if (isDiamond && a.role === 'entry' && b.role === 'entry') continue;
      v.push(`"${label(doc, a.node)}": ${a.name} and ${b.name} share a port`);
    }
  }
  return v;
}

type Seg = { a: Pt; b: Pt; h: boolean };
function segs(wp: Pt[]): Seg[] {
  const out: Seg[] = [];
  for (let i = 0; i < wp.length - 1; i++) {
    const a = wp[i], b = wp[i + 1];
    if (Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5) continue;
    out.push({ a, b, h: Math.abs(a.y - b.y) < 0.5 });
  }
  return out;
}

function sharedTrunks(edges: RoutedEdge[]): string[] {
  const v: string[] = [];
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const A = segs(edges[i].wp), B = segs(edges[j].wp);
      let hit = false;
      for (const s of A) {
        for (const t of B) {
          if (s.h !== t.h) continue;
          const c1 = s.h ? s.a.y : s.a.x, c2 = t.h ? t.a.y : t.a.x;
          if (Math.abs(c1 - c2) > 2) continue;
          const [s0, s1] = s.h ? [Math.min(s.a.x, s.b.x), Math.max(s.a.x, s.b.x)] : [Math.min(s.a.y, s.b.y), Math.max(s.a.y, s.b.y)];
          const [t0, t1] = t.h ? [Math.min(t.a.x, t.b.x), Math.max(t.a.x, t.b.x)] : [Math.min(t.a.y, t.b.y), Math.max(t.a.y, t.b.y)];
          if (Math.min(s1, t1) - Math.max(s0, t0) > TRUNK_MIN_OVERLAP) { hit = true; break; }
        }
        if (hit) break;
      }
      if (hit) v.push(`${edges[i].name} and ${edges[j].name} share a trunk`);
    }
  }
  return v;
}

/** Perpendicular interior crossings between every pair of edges. */
export function crossings(edges: RoutedEdge[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      for (const s of segs(edges[i].wp)) {
        for (const t of segs(edges[j].wp)) {
          if (s.h === t.h) continue;
          const h = s.h ? s : t, vv = s.h ? t : s;
          const x = vv.a.x, y = h.a.y;
          if (x <= Math.min(h.a.x, h.b.x) + 0.5 || x >= Math.max(h.a.x, h.b.x) - 0.5) continue;
          if (y <= Math.min(vv.a.y, vv.b.y) + 0.5 || y >= Math.max(vv.a.y, vv.b.y) - 0.5) continue;
          out.push({ x, y });
        }
      }
    }
  }
  return out;
}

function labelProblems(doc: FlowDocument, routes: Map<string, RouteResult>, edges: RoutedEdge[]): string[] {
  const v: string[] = [];
  const xs = crossings(edges);
  for (const e of doc.edges) {
    const text = e.label ?? e.condition;
    if (!text || e.from === e.to) continue;
    const r = findRoute(routes, doc, e);
    if (!r) continue;
    const p = r.labelPosition;
    const name = edgeName(doc, e.from, e.to, e.condition);
    for (const c of xs) {
      if (Math.abs(c.x - p.x) < LABEL_CROSSING_CLEARANCE && Math.abs(c.y - p.y) < LABEL_CROSSING_CLEARANCE) {
        v.push(`${name}: label sits on an edge crossing`);
        break;
      }
    }
    for (const [id, n] of doc.nodes) {
      const b = box(n);
      if (p.x > b.x0 && p.x < b.x1 && p.y > b.y0 && p.y < b.y1) {
        v.push(`${name}: label sits inside "${label(doc, id)}"`);
        break;
      }
    }
  }
  return v;
}

/** Every invariant violation in a routed document. Empty means clean. */
export function routeViolations(doc: FlowDocument, routes: Map<string, RouteResult>): string[] {
  const edges = routedEdges(doc, routes);
  return [
    ...edges.flatMap(e => edgeViolations(doc, e)),
    ...portStacking(doc, edges),
    ...sharedTrunks(edges),
    ...labelProblems(doc, routes, edges),
  ];
}
