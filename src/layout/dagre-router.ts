/**
 * Obstacle-aware orthogonal routing for dagre-positioned documents.
 *
 * Used when the grid layout did not run (dagre fallback, `@layout dagre`)
 * and the document has no swimlanes. The plain orthogonal router picks
 * one straight/L/Z path from centre offsets and never looks at other
 * nodes. This module keeps that path when it is clean, and otherwise
 * searches a small set of alternatives:
 *
 *   ports    every cardinal exit × entry pair (a decision keeps its
 *            pre-assigned exit tip); rectangle faces may slide the port
 *            along the face to line up with the other end or to avoid a
 *            port that another edge already uses
 *   shapes   straight, L, Z through one lane, or a two-lane detour
 *   lanes    x/y lines just outside each node (+ margin), midpoints
 *            between them, and dagre's own dummy-node points
 *
 * A candidate must not pierce any other node (box + 8px), must not run
 * back through its own source or target, must not reuse an occupied port
 * and must leave room for the arrowhead. Among valid candidates the
 * cheapest wins (length, bends, shared trunks, crossings, entry side).
 * When nothing is valid the plain path is kept, so this can only help.
 *
 * State is per document: ports and segments of edges routed earlier are
 * recorded in the context so later edges avoid them.
 */

import type { FlowDocument, FlowEdge, FlowNode } from '../parser/ast.js';
import { getPortForNodeShape, type CardinalDir } from './shape-ports.js';

type Pt = { x: number; y: number };
interface Box { x0: number; y0: number; x1: number; y1: number }

/** Clearance kept between a route and any node that is not its endpoint. */
const MARGIN = 8;
/** Extra distance beyond the margin for lanes beside a node. */
const LANE_GAP = 6;
/** Minimum straight run out of a port and into a port (fits the arrowhead). */
const STUB = 16;
/** Minimum distance between two ports on the same node. */
const PORT_PITCH = 16;
const BEND_COST = 30;
/** How far outside the endpoints' span a two-lane detour may reach. */
const DETOUR_REACH = 400;
/** Lanes per axis tried for a two-lane detour (nearest to the endpoints). */
const DETOUR_LANES = 16;
const TRUNK_COST = 400;
const CROSS_COST = 25;
const DIRS: CardinalDir[] = ['N', 'S', 'E', 'W'];

const VEC: Record<CardinalDir, Pt> = {
  N: { x: 0, y: -1 }, S: { x: 0, y: 1 }, E: { x: 1, y: 0 }, W: { x: -1, y: 0 },
};

interface RoutedRecord { from: string; to: string; wp: Pt[] }

export interface DagreRouteContext {
  doc: FlowDocument;
  boxes: Map<string, Box>;
  lanesX: number[];
  lanesY: number[];
  /** nodeId -> ports already used, with role. */
  ports: Map<string, Array<{ p: Pt; role: 'exit' | 'entry' }>>;
  routed: RoutedRecord[];
}

function nodeBox(n: FlowNode, grow = 0): Box {
  const hw = (n.width ?? 180) / 2 + grow;
  const hh = (n.height ?? 44) / 2 + grow;
  return { x0: (n.x ?? 0) - hw, y0: (n.y ?? 0) - hh, x1: (n.x ?? 0) + hw, y1: (n.y ?? 0) + hh };
}

function uniqSorted(vals: number[]): number[] {
  const s = [...new Set(vals.map(v => Math.round(v)))].sort((a, b) => a - b);
  return s;
}

export function createDagreRouteContext(doc: FlowDocument): DagreRouteContext {
  const boxes = new Map<string, Box>();
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [id, n] of doc.nodes) {
    const b = nodeBox(n);
    boxes.set(id, b);
    xs.push(b.x0 - MARGIN - LANE_GAP, b.x1 + MARGIN + LANE_GAP);
    ys.push(b.y0 - MARGIN - LANE_GAP, b.y1 + MARGIN + LANE_GAP);
  }
  // Midpoints between neighbouring node edges give centred lanes in gaps.
  const edgesX = uniqSorted([...boxes.values()].flatMap(b => [b.x0, b.x1]));
  const edgesY = uniqSorted([...boxes.values()].flatMap(b => [b.y0, b.y1]));
  for (let i = 0; i < edgesX.length - 1; i++) xs.push((edgesX[i] + edgesX[i + 1]) / 2);
  for (let i = 0; i < edgesY.length - 1; i++) ys.push((edgesY[i] + edgesY[i + 1]) / 2);
  // Dagre's dummy-node points sit in space it reserved for long edges.
  for (const e of doc.edges) {
    const pts = e.points ?? [];
    for (let i = 1; i < pts.length - 1; i++) { xs.push(pts[i].x); ys.push(pts[i].y); }
  }
  return {
    doc, boxes,
    lanesX: uniqSorted(xs),
    lanesY: uniqSorted(ys),
    ports: new Map(),
    routed: [],
  };
}

// ── Decision exits ───────────────────────────────────────────────────

/**
 * Dagre-mode adjustment of the shared decision exit pre-pass.
 *
 * `assignDecisionExits` gives yes the S tip and sends no out of a side
 * tip toward its target. When the no-target sits directly under the
 * diamond, that side exit has to turn back under the diamond (and often
 * runs down the yes trunk). In dagre layouts this is common, so the
 * branch whose target is most directly below takes S, and a branch
 * displaced from S moves to the side tip facing its own target.
 * Grid layouts never reach this function.
 */
export function adjustDecisionExitsForDagre(
  doc: FlowDocument, exits: Map<string, CardinalDir>, keyOf: (i: number, e: FlowEdge) => string,
): Map<string, CardinalDir> {
  const out = new Map(exits);
  const byDecision = new Map<string, Array<{ key: string; edge: FlowEdge }>>();
  doc.edges.forEach((edge, i) => {
    const key = keyOf(i, edge);
    if (!out.has(key)) return;
    const list = byDecision.get(edge.from) ?? [];
    list.push({ key, edge });
    byDecision.set(edge.from, list);
  });
  for (const [decId, branches] of byDecision) {
    const dec = doc.nodes.get(decId);
    if (!dec) continue;
    const cx = dec.x ?? 0;
    const below = branches
      .map(b => ({ ...b, to: doc.nodes.get(b.edge.to) }))
      .filter(b => {
        if (!b.to || (b.to.y ?? 0) <= (dec.y ?? 0)) return false;
        const tb = nodeBox(b.to);
        return cx > tb.x0 && cx < tb.x1;
      })
      .sort((a, b) => Math.abs((a.to!.x ?? 0) - cx) - Math.abs((b.to!.x ?? 0) - cx));
    const best = below[0];
    if (!best || out.get(best.key) === 'S') continue;
    const onS = branches.find(b => out.get(b.key) === 'S');
    if (!onS) {
      out.set(best.key, 'S');
      continue;
    }
    const sTarget = doc.nodes.get(onS.edge.to);
    const side: CardinalDir = ((sTarget?.x ?? 0) - cx) >= 0 ? 'E' : 'W';
    const taken = branches.some(b => b.key !== best.key && out.get(b.key) === side);
    if (taken) continue;
    out.set(best.key, 'S');
    out.set(onS.key, side);
  }
  return out;
}

// ── Geometry helpers ─────────────────────────────────────────────────

function segHitsBox(a: Pt, b: Pt, r: Box): boolean {
  const sx0 = Math.min(a.x, b.x), sx1 = Math.max(a.x, b.x);
  const sy0 = Math.min(a.y, b.y), sy1 = Math.max(a.y, b.y);
  return sx1 > r.x0 && sx0 < r.x1 && sy1 > r.y0 && sy0 < r.y1;
}

/** Drop duplicate and collinear-continuing points. Returns null on a 180° spike. */
function simplify(points: Pt[]): Pt[] | null {
  const pts: Pt[] = [];
  for (const p of points) {
    const q = pts[pts.length - 1];
    if (q && Math.abs(q.x - p.x) < 0.5 && Math.abs(q.y - p.y) < 0.5) continue;
    pts.push({ x: p.x, y: p.y });
  }
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1], b = pts[i], c = pts[i + 1];
    const d1x = Math.sign(Math.round(b.x - a.x)), d1y = Math.sign(Math.round(b.y - a.y));
    const d2x = Math.sign(Math.round(c.x - b.x)), d2y = Math.sign(Math.round(c.y - b.y));
    if (d1x === d2x && d1y === d2y) continue; // straight through
    if (d1x === -d2x && d1y === -d2y) return null; // reversal
    out.push(b);
  }
  out.push(pts[pts.length - 1]);
  for (let i = 0; i < out.length - 1; i++) {
    const a = out[i], b = out[i + 1];
    if (Math.abs(a.x - b.x) > 0.5 && Math.abs(a.y - b.y) > 0.5) return null;
  }
  return out;
}

function pathLength(wp: Pt[]): number {
  let l = 0;
  for (let i = 0; i < wp.length - 1; i++) l += Math.abs(wp[i + 1].x - wp[i].x) + Math.abs(wp[i + 1].y - wp[i].y);
  return l;
}

/** Distance from a port to the edge of its node's box along `dir`. */
function insetToBox(p: Pt, b: Box, dir: CardinalDir): number {
  switch (dir) {
    case 'N': return Math.max(0, p.y - b.y0);
    case 'S': return Math.max(0, b.y1 - p.y);
    case 'E': return Math.max(0, b.x1 - p.x);
    case 'W': return Math.max(0, p.x - b.x0);
  }
}

/** How far a port may slide from the face centre and stay off the corners. */
function faceLimit(n: FlowNode, dir: CardinalDir, radius: number): number {
  const half = (dir === 'N' || dir === 'S' ? (n.width ?? 180) : (n.height ?? 44)) / 2;
  return Math.max(0, half - Math.max(radius, 8) - 4);
}

/** Ports a face can offer: centre, aligned with `align`, and spread slots. */
function faceOffsets(
  n: FlowNode, dir: CardinalDir, align: number | null, radius: number, spread: boolean,
): number[] {
  if (n.shape === 'decision') return [0];
  const limit = faceLimit(n, dir, radius);
  // Spread slots only matter once another edge has claimed a port here.
  const raw = spread ? [0, PORT_PITCH, -PORT_PITCH, 2 * PORT_PITCH, -2 * PORT_PITCH] : [0];
  if (align !== null) {
    const centre = dir === 'N' || dir === 'S' ? (n.x ?? 0) : (n.y ?? 0);
    raw.push(align - centre);
  }
  return [...new Set(raw.filter(o => Math.abs(o) <= limit))];
}

/** Port on `dir`'s face, `offset` px along +x (N/S faces) or +y (E/W). */
function portAt(n: FlowNode, dir: CardinalDir, offset: number): Pt {
  return getPortForNodeShape(n, dir, offset);
}

// ── Validation and cost ──────────────────────────────────────────────

function portFree(ctx: DagreRouteContext, nodeId: string, p: Pt, role: 'exit' | 'entry'): boolean {
  const used = ctx.ports.get(nodeId);
  if (!used) return true;
  const isDiamond = ctx.doc.nodes.get(nodeId)?.shape === 'decision';
  for (const u of used) {
    if (isDiamond && role === 'entry' && u.role === 'entry') continue; // inbound tips converge by convention
    if (Math.hypot(u.p.x - p.x, u.p.y - p.y) < PORT_PITCH - 0.5) return false;
  }
  return true;
}

function isValid(ctx: DagreRouteContext, edge: FlowEdge, wp: Pt[]): boolean {
  const last = wp.length - 2;
  if (last < 0) return false;
  for (const [id, b] of ctx.boxes) {
    if (id === edge.from || id === edge.to) continue;
    const r = { x0: b.x0 - MARGIN, y0: b.y0 - MARGIN, x1: b.x1 + MARGIN, y1: b.y1 + MARGIN };
    for (let i = 0; i <= last; i++) if (segHitsBox(wp[i], wp[i + 1], r)) return false;
  }
  const sb = ctx.boxes.get(edge.from)!;
  const tb = ctx.boxes.get(edge.to)!;
  const shrink = (b: Box): Box => ({ x0: b.x0 + 1, y0: b.y0 + 1, x1: b.x1 - 1, y1: b.y1 - 1 });
  const s = shrink(sb), t = shrink(tb);
  for (let i = 1; i <= last; i++) if (segHitsBox(wp[i], wp[i + 1], s)) return false;
  for (let i = 0; i < last; i++) if (segHitsBox(wp[i], wp[i + 1], t)) return false;
  // Arrowhead room: the final run must reach STUB past the target's box.
  const p = wp[wp.length - 2], q = wp[wp.length - 1];
  const finalLen = Math.abs(q.x - p.x) + Math.abs(q.y - p.y);
  const lastDir: CardinalDir = Math.abs(q.x - p.x) > 0.5 ? (q.x < p.x ? 'E' : 'W') : (q.y < p.y ? 'S' : 'N');
  if (finalLen - insetToBox(q, tb, lastDir) < STUB - 0.5) return false;
  if (!portFree(ctx, edge.from, wp[0], 'exit')) return false;
  if (!portFree(ctx, edge.to, wp[wp.length - 1], 'entry')) return false;
  if (sharesTrunk(ctx, wp)) return false;
  return true;
}

type Seg = { a: Pt; b: Pt; h: boolean };
function segsOf(wp: Pt[]): Seg[] {
  const out: Seg[] = [];
  for (let i = 0; i < wp.length - 1; i++) {
    const a = wp[i], b = wp[i + 1];
    if (Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5) continue;
    out.push({ a, b, h: Math.abs(a.y - b.y) < 0.5 });
  }
  return out;
}

function collinearOverlap(s: Seg, t: Seg): number {
  if (s.h !== t.h) return 0;
  const c1 = s.h ? s.a.y : s.a.x, c2 = t.h ? t.a.y : t.a.x;
  if (Math.abs(c1 - c2) > 4) return 0;
  const r = (g: Seg) => g.h ? [Math.min(g.a.x, g.b.x), Math.max(g.a.x, g.b.x)] : [Math.min(g.a.y, g.b.y), Math.max(g.a.y, g.b.y)];
  const [s0, s1] = r(s), [t0, t1] = r(t);
  return Math.min(s1, t1) - Math.max(s0, t0);
}

function sharesTrunk(ctx: DagreRouteContext, wp: Pt[]): boolean {
  const mine = segsOf(wp);
  for (const other of ctx.routed) {
    for (const t of segsOf(other.wp)) {
      for (const s of mine) if (collinearOverlap(s, t) > 8) return true;
    }
  }
  return false;
}

function crossingCount(ctx: DagreRouteContext, wp: Pt[]): number {
  let n = 0;
  const mine = segsOf(wp);
  for (const other of ctx.routed) {
    for (const t of segsOf(other.wp)) {
      for (const s of mine) {
        if (s.h === t.h) continue;
        const h = s.h ? s : t, v = s.h ? t : s;
        const x = v.a.x, y = h.a.y;
        if (x > Math.min(h.a.x, h.b.x) + 0.5 && x < Math.max(h.a.x, h.b.x) - 0.5 &&
            y > Math.min(v.a.y, v.b.y) + 0.5 && y < Math.max(v.a.y, v.b.y) - 0.5) n++;
      }
    }
  }
  return n;
}

function baseCost(wp: Pt[], offsetCost: number): number {
  return pathLength(wp) + BEND_COST * (wp.length - 2) + offsetCost;
}

function extraCost(ctx: DagreRouteContext, from: FlowNode, to: FlowNode, wp: Pt[], exitDir: CardinalDir, entryDir: CardinalDir): number {
  let c = CROSS_COST * crossingCount(ctx, wp);
  const dy = (to.y ?? 0) - (from.y ?? 0);
  // Flow direction: forward edges come in from above, back-edges from below.
  if (dy > 20 && entryDir === 'S') c += 500;
  if (dy < -20 && entryDir === 'N') c += 300;
  if (from.shape === 'decision' && exitDir === 'N') c += 1000;
  // Parallelograms slant: their side ports float off the outline.
  if (from.shape === 'io' && (exitDir === 'E' || exitDir === 'W')) c += 60;
  if (to.shape === 'io' && (entryDir === 'E' || entryDir === 'W')) c += 60;
  return c;
}

// ── Candidate generation ─────────────────────────────────────────────

interface Candidate { wp: Pt[]; base: number; exitDir: CardinalDir; entryDir: CardinalDir }

/**
 * Search stages, cheapest first: 0 = straight, L and midpoint Z;
 * 1 = Z through any lane; 2 = two-lane detours.
 */
type Stage = 0 | 1 | 2;

function connectors(p1: Pt, q1: Pt, ctx: DagreRouteContext, stage: Stage): Pt[][] {
  const out: Pt[][] = [];
  if (stage === 0) {
    if (Math.abs(p1.x - q1.x) < 0.5 || Math.abs(p1.y - q1.y) < 0.5) out.push([]);
    out.push([{ x: q1.x, y: p1.y }], [{ x: p1.x, y: q1.y }]);
    const mx = (p1.x + q1.x) / 2, my = (p1.y + q1.y) / 2;
    out.push([{ x: mx, y: p1.y }, { x: mx, y: q1.y }], [{ x: p1.x, y: my }, { x: q1.x, y: my }]);
    return out;
  }
  // Detours stay near the endpoints; far lanes only add length.
  const near = (v: number, a: number, b: number) =>
    v >= Math.min(a, b) - DETOUR_REACH && v <= Math.max(a, b) + DETOUR_REACH;
  if (stage === 1) {
    for (const x of ctx.lanesX) if (near(x, p1.x, q1.x)) out.push([{ x, y: p1.y }, { x, y: q1.y }]);
    for (const y of ctx.lanesY) if (near(y, p1.y, q1.y)) out.push([{ x: p1.x, y }, { x: q1.x, y }]);
  } else {
    const closest = (lanes: number[], a: number, b: number) => lanes
      .filter(v => near(v, a, b))
      .sort((u, v) => Math.min(Math.abs(u - a), Math.abs(u - b)) - Math.min(Math.abs(v - a), Math.abs(v - b)))
      .slice(0, DETOUR_LANES);
    const lx = closest(ctx.lanesX, p1.x, q1.x);
    const ly = closest(ctx.lanesY, p1.y, q1.y);
    for (const x of lx) {
      for (const y of ly) {
        out.push([{ x, y: p1.y }, { x, y }, { x: q1.x, y }]);
        out.push([{ x: p1.x, y }, { x, y }, { x, y: q1.y }]);
      }
    }
  }
  return out;
}

function candidates(
  ctx: DagreRouteContext, from: FlowNode, to: FlowNode,
  exitDirs: CardinalDir[], radius: number, stage: Stage, alignedOnly = false,
): Candidate[] {
  const out: Candidate[] = [];
  const sb = ctx.boxes.get(from.id)!;
  const tb = ctx.boxes.get(to.id)!;
  for (const exitDir of exitDirs) {
    for (const entryDir of DIRS) {
      const ev = VEC[exitDir], nv = VEC[entryDir];
      for (const eo of faceOffsets(from, exitDir, null, radius, ctx.ports.has(from.id))) {
        const P = portAt(from, exitDir, eo);
        const p1 = { x: P.x + ev.x * (insetToBox(P, sb, exitDir) + STUB), y: P.y + ev.y * (insetToBox(P, sb, exitDir) + STUB) };
        const align = entryDir === 'N' || entryDir === 'S' ? p1.x : p1.y;
        for (const no of faceOffsets(to, entryDir, align, radius, ctx.ports.has(to.id))) {
          const Q = portAt(to, entryDir, no);
          const qIn = insetToBox(Q, tb, entryDir) + STUB;
          const q1 = { x: Q.x + nv.x * qIn, y: Q.y + nv.y * qIn };
          const offCost = Math.abs(eo) * 0.5 + Math.abs(no) * 0.5;
          if (alignedOnly && stage === 1) continue;
          for (const mid of connectors(p1, q1, ctx, stage)) {
            const wp = simplify([P, p1, ...mid, q1, Q]);
            if (!wp) continue;
            out.push({ wp, base: baseCost(wp, offCost), exitDir, entryDir });
          }
        }
        // Lane-aligned entry: slide the target port onto a lane so the
        // route drops straight in after one turn (rectangle faces only).
        if (stage === 1 && to.shape !== 'decision') {
          const vertical = entryDir === 'N' || entryDir === 'S';
          const centre = vertical ? (to.x ?? 0) : (to.y ?? 0);
          const lanes = vertical ? ctx.lanesX : ctx.lanesY;
          const limit = faceLimit(to, entryDir, radius);
          for (const lane of lanes) {
            const no = lane - centre;
            if (Math.abs(no) > limit) continue;
            const Q = portAt(to, entryDir, no);
            const turn = vertical ? { x: lane, y: p1.y } : { x: p1.x, y: lane };
            const wp = simplify([P, p1, turn, Q]);
            if (!wp) continue;
            out.push({ wp, base: baseCost(wp, Math.abs(eo) * 0.5 + Math.abs(no) * 0.5), exitDir, entryDir });
          }
        }
      }
    }
  }
  return out.sort((a, b) => a.base - b.base);
}

function best(
  ctx: DagreRouteContext, edge: FlowEdge, from: FlowNode, to: FlowNode, list: Candidate[],
  bound = Infinity,
): Pt[] | null {
  let bestWp: Pt[] | null = null;
  let bestCost = bound;
  for (const c of list) {
    if (c.base >= bestCost) break;
    if (!isValid(ctx, edge, c.wp)) continue;
    const cost = c.base + extraCost(ctx, from, to, c.wp, c.exitDir, c.entryDir);
    if (cost < bestCost) { bestCost = cost; bestWp = c.wp; }
  }
  return bestWp;
}

/** Cardinal side a path leaves its source from. */
function leaveDir(wp: Pt[]): CardinalDir {
  const a = wp[0], b = wp[1];
  if (Math.abs(b.x - a.x) > Math.abs(b.y - a.y)) return b.x > a.x ? 'E' : 'W';
  return b.y > a.y ? 'S' : 'N';
}

/** Cardinal side of the target a path enters through. */
function arriveDir(wp: Pt[]): CardinalDir {
  const a = wp[wp.length - 2], b = wp[wp.length - 1];
  if (Math.abs(b.x - a.x) > Math.abs(b.y - a.y)) return b.x > a.x ? 'W' : 'E';
  return b.y > a.y ? 'N' : 'S';
}

/**
 * Route one edge. `plain` is the path the simple orthogonal router built;
 * it is kept when valid. `decisionExit` pins a decision source's exit tip.
 */
export function routeDagreEdge(
  ctx: DagreRouteContext,
  edge: FlowEdge,
  from: FlowNode,
  to: FlowNode,
  plain: Pt[],
  radius: number,
  decisionExit?: CardinalDir,
): Pt[] {
  const fromN = { ...from, id: edge.from };
  const toN = { ...to, id: edge.to };
  const exitDirs: CardinalDir[] = from.shape === 'decision'
    ? (decisionExit ? [decisionExit] : ['S', 'E', 'W'])
    : DIRS;
  // Stages 0 and 1 compete on cost (a lane-aligned port often beats a
  // midpoint Z); two-lane detours are the expensive last resort.
  const simple = (dirs: CardinalDir[], alignedOnly = false): Candidate[] => [
    ...candidates(ctx, fromN, toN, dirs, radius, 0),
    ...candidates(ctx, fromN, toN, dirs, radius, 1, alignedOnly),
  ].sort((a, b) => a.base - b.base);

  let wp: Pt[] | null = null;
  if (isValid(ctx, edge, plain)) {
    // The plain path is clean; still take a strictly cheaper simple one
    // when it has bends to save (a straight drop through a slid port
    // instead of a Z, or one bend instead of two).
    if (plain.length > 2) {
      const plainCost = baseCost(plain, 0)
        + extraCost(ctx, fromN, toN, plain, leaveDir(plain), arriveDir(plain));
      wp = best(ctx, edge, fromN, toN, simple(exitDirs, true), plainCost - 1);
    }
    wp = wp ?? plain;
  } else {
    const search = (dirs: CardinalDir[]): Pt[] | null =>
      best(ctx, edge, fromN, toN, simple(dirs))
        ?? best(ctx, edge, fromN, toN, candidates(ctx, fromN, toN, dirs, radius, 2));
    wp = search(exitDirs);
    // A pinned decision tip can be unusable (e.g. an inbound edge already
    // landed on it). Any clean tip beats a path through the diamond.
    if (!wp && exitDirs.length < DIRS.length) wp = search(DIRS);
  }
  const chosen = wp ?? plain;
  const list = ctx.ports.get(edge.from) ?? [];
  list.push({ p: chosen[0], role: 'exit' });
  ctx.ports.set(edge.from, list);
  const list2 = ctx.ports.get(edge.to) ?? [];
  list2.push({ p: chosen[chosen.length - 1], role: 'entry' });
  ctx.ports.set(edge.to, list2);
  ctx.routed.push({ from: edge.from, to: edge.to, wp: chosen });
  return chosen;
}

// ── Labels ───────────────────────────────────────────────────────────

function pointAt(wp: Pt[], dist: number): Pt {
  let d = dist;
  for (let i = 0; i < wp.length - 1; i++) {
    const a = wp[i], b = wp[i + 1];
    const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    if (d <= len) {
      const t = len > 0 ? d / len : 0;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    d -= len;
  }
  return wp[wp.length - 1];
}

/**
 * Label position for a routed edge. Decision branches label their first
 * run just outside the diamond; other edges label the middle of their
 * longest segment. The spot then slides along the path until it is clear
 * of edge crossings and nodes.
 */
export function placeDagreLabel(
  ctx: DagreRouteContext, edge: FlowEdge, wp: Pt[], text: string,
): Pt {
  const from = ctx.doc.nodes.get(edge.from)!;
  const sb = ctx.boxes.get(edge.from)!;
  const total = pathLength(wp);
  let start: number;
  if (from.shape === 'decision') {
    // Distance until the path leaves the diamond's box, then a bit more.
    let d = 0;
    for (let s = 0; s <= total; s += 2) {
      const p = pointAt(wp, s);
      if (p.x < sb.x0 || p.x > sb.x1 || p.y < sb.y0 || p.y > sb.y1) { d = s; break; }
    }
    start = Math.min(d + 14, total / 2);
  } else {
    let bestLen = -1, acc = 0;
    start = total / 2;
    for (let i = 0; i < wp.length - 1; i++) {
      const len = Math.abs(wp[i + 1].x - wp[i].x) + Math.abs(wp[i + 1].y - wp[i].y);
      if (len > bestLen) { bestLen = len; start = acc + len / 2; }
      acc += len;
    }
  }
  const halfW = text.length * 3.75 + 6;
  const halfH = 10;
  const xs = crossingPoints(ctx);
  const clear = (p: Pt): boolean => {
    for (const c of xs) if (Math.abs(c.x - p.x) < halfW + 2 && Math.abs(c.y - p.y) < halfH + 2) return false;
    for (const b of ctx.boxes.values()) {
      if (p.x + halfW > b.x0 && p.x - halfW < b.x1 && p.y + halfH > b.y0 && p.y - halfH < b.y1) return false;
    }
    return true;
  };
  for (let k = 0; k <= total / 6; k++) {
    for (const s of k === 0 ? [start] : [start + 6 * k, start - 6 * k]) {
      if (s < 0 || s > total) continue;
      const p = pointAt(wp, s);
      if (clear(p)) return { x: Math.round(p.x), y: Math.round(p.y) };
    }
  }
  const p = pointAt(wp, start);
  return { x: Math.round(p.x), y: Math.round(p.y) };
}

let crossingCache: { ctx: DagreRouteContext; n: number; pts: Pt[] } | null = null;
function crossingPoints(ctx: DagreRouteContext): Pt[] {
  if (crossingCache && crossingCache.ctx === ctx && crossingCache.n === ctx.routed.length) return crossingCache.pts;
  const pts: Pt[] = [];
  const all = ctx.routed.map(r => segsOf(r.wp));
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      for (const s of all[i]) {
        for (const t of all[j]) {
          if (s.h === t.h) continue;
          const h = s.h ? s : t, v = s.h ? t : s;
          const x = v.a.x, y = h.a.y;
          if (x > Math.min(h.a.x, h.b.x) + 0.5 && x < Math.max(h.a.x, h.b.x) - 0.5 &&
              y > Math.min(v.a.y, v.b.y) + 0.5 && y < Math.max(v.a.y, v.b.y) - 0.5) pts.push({ x, y });
        }
      }
    }
  }
  crossingCache = { ctx, n: ctx.routed.length, pts };
  return pts;
}
