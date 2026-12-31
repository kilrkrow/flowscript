/**
 * Layout engine v2 — placement and routing designed together.
 *
 * Spec: docs/layout-spec.md. Pipeline:
 *   size → rank → columns (tidy tree with contours) → rows → route → labels
 *
 * Nodes are placed so that most edges are straight lines between side
 * centers; the router then picks the cheapest clean shape (straight, L, Z,
 * U) between center ports, one edge per side where it can.
 */

import type { FlowDocument, FlowNode, FlowEdge, Direction } from '../../parser/ast.js';
import { getDirection, getDirective, getRouting } from '../../parser/ast.js';
import { getPortForNodeShape } from '../shape-ports.js';
import { sizeNodeForLayout } from '../dagre-layout.js';
import { wrapLabelBalanced } from '../text-wrap.js';
import {
  edgeId, waypointsToRoundedPath, applyLineJumps, type RouteResult,
} from '../router.js';

type Side = 'N' | 'S' | 'E' | 'W';
interface Pt { x: number; y: number }
interface Box { x0: number; y0: number; x1: number; y1: number }

const SIDES: Side[] = ['N', 'S', 'E', 'W'];
const VEC: Record<Side, Pt> = { N: { x: 0, y: -1 }, S: { x: 0, y: 1 }, E: { x: 1, y: 0 }, W: { x: -1, y: 0 } };

const ROW_GAP = 64;
const COL_GAP = 64;
/** Column gap in use (raised when an edge finds no clean path). */
let colGap = COL_GAP;
/** Extra column gap where a group's border falls between two boxes (raised when a line has no room beside a group). */
let groupGap = 0;
const LANE_HEADER = 120;
const TRACK = 14;           // spacing between parallel edges in one gap
const MARGIN = 10;          // clearance around boxes for edge segments
// Shortest final leg into a target: arrowhead (10 * 1.5px stroke) plus the
// rounded bend (8px) plus a few px of straight line, so the line meets the
// arrowhead's back, not its corner.
const ENTRY_MIN = 28;
const STUB_HALF = 8;        // contour half-width of a vertical branch drop
const PARALLEL_MIN = 10;    // closest two parallel edges may run
/**
 * Issue #78 (revised): in a top-to-bottom diagram without swimlanes, side
 * branches open right only when the master layout puts Start clearly right
 * of centre. Balanced diagrams keep master's layout.
 */
let tbRight = false;
const RIGHT_BIAS_AT = 2 / 3;

/** Start's centre as a share of the width spanned by all boxes (0 = left edge). */
function startShare(doc: FlowDocument): number {
  const nodes = [...doc.nodes.values()];
  if (!nodes.length) return 0;
  const start = nodes.find(n => n.shape === 'start') ?? nodes[0];
  const x0 = Math.min(...nodes.map(n => n.x! - n.width! / 2));
  const x1 = Math.max(...nodes.map(n => n.x! + n.width! / 2));
  return x1 > x0 ? (start.x! - x0) / (x1 - x0) : 0;
}
const GROUP_GAP = 32;       // extra space above a row where a group starts
const GROUP_PAD = 24;       // a group's border sits this far left and right of its members
const GROUP_CLEAR = 16;     // space between a group's border and a line running beside it
const NEAR_GROUP = 250;     // cost of a line running closer than that (less than a crossing or a bend)
const NEAR_BOX = 100;       // cost of a line beside a group running closer than TRACK to a box across from it

// ── public entry ──────────────────────────────────────────────────────

const routesForDoc: WeakMap<FlowDocument, Map<string, RouteResult>> = new WeakMap();

export function isV2(doc: FlowDocument): boolean {
  const engine = getDirective(doc, 'engine', '').toLowerCase();
  if (engine) return engine !== 'classic';
  // v2 is the default; it draws orthogonal edges only, so bezier/polyline
  // documents keep the classic engine unless they ask for v2.
  return getRouting(doc) === 'orthogonal';
}

export function getV2Routes(doc: FlowDocument): Map<string, RouteResult> | undefined {
  return routesForDoc.get(doc);
}

/** Place every node (and group / lane box) and route every edge. */
export function layoutV2(doc: FlowDocument): void {
  const g = buildGraph(doc);
  for (const n of doc.nodes.values()) {
    const { width, height } = n.shape === 'circle' ? sizeCircle(n) : sizeNodeForLayout(n);
    n.width = width; n.height = height;
  }
  const dir = getDirection(doc);
  const horizontal = dir === 'LR' || dir === 'RL';
  tbRight = false;
  if (dir === 'TB' && doc.lanes.length === 0) {
    // Trial: lay out as master did; switch to right-opening branches only if
    // that layout puts Start's centre past two thirds of the width.
    placeAndRoute(doc, g, dir, horizontal, new Map());
    tbRight = startShare(doc) > RIGHT_BIAS_AT;
  }
  // Place and route; if some edge finds no clean path, widen the column
  // gaps and try again (constraints only grow, so this converges).
  let routes: Map<string, RouteResult> = new Map();
  for (let attempt = 0; attempt < 4; attempt++) {
    colGap = COL_GAP + attempt * 40;
    const failed = placeAndRoute(doc, g, dir, horizontal, routes = new Map());
    if (failed === 0) break;
  }
  // Lines still tight against a group: give that group's neighbors more room,
  // and keep the wider layout only if it helps.
  const crowded = doc.lanes.length ? 0 : crowdedLines(routes);
  if (crowded > 0) {
    groupGap = GROUP_PAD;
    const failed = placeAndRoute(doc, g, dir, horizontal, routes = new Map());
    if (failed > 0 || crowdedLines(routes) >= crowded) {
      groupGap = 0;
      placeAndRoute(doc, g, dir, horizontal, routes = new Map());
    }
    groupGap = 0;
  }
  colGap = COL_GAP;
  tbRight = false;
  routesForDoc.set(doc, routes);
}

function placeAndRoute(doc: FlowDocument, g: Graph, dir: Direction, horizontal: boolean, routes: Map<string, RouteResult>): number {
  // Place in TB space; for LR/RL, swap sizes first and rotate afterwards.
  if (horizontal) for (const n of doc.nodes.values()) [n.width, n.height] = [n.height, n.width];
  const rank = assignRanks(g);
  if (doc.lanes.length === 0) bandGroups(doc, g, rank);
  if (doc.lanes.length > 0) placeLanes(doc, g, rank);
  else placeTree(doc, g, rank, tbRight);
  placeRows(doc, g, rank);

  if (horizontal) for (const n of doc.nodes.values()) {
    [n.x, n.y] = [n.y!, n.x!];
    [n.width, n.height] = [n.height, n.width];
  }
  if (dir === 'BT' || dir === 'RL') {
    const key = dir === 'BT' ? 'y' : 'x';
    const max = Math.max(...[...doc.nodes.values()].map(n => n[key]!));
    for (const n of doc.nodes.values()) n[key] = max - n[key]!;
  }
  normalize(doc);
  layoutLanes(doc, dir);
  layoutGroups(doc);

  return routeAll(doc, g, rank, dir, routes);
}

/** Circles wrap short (12 chars) and grow to hold the text block. */
function sizeCircle(n: FlowNode): { width: number; height: number } {
  const lines = wrapLabelBalanced(n.label, 12);
  n.labelLines = lines.length > 1 ? lines : undefined;
  const tw = Math.max(...lines.map(l => l.length)) * 13 * 0.58;
  const th = lines.length * 13 * 1.3;
  const d = Math.max(64, Math.round(Math.hypot(tw, th) + 16));
  return { width: d, height: d };
}

// ── graph ─────────────────────────────────────────────────────────────

interface GEdge {
  i: number;
  e: FlowEdge;
  from: string;
  to: string;
  back: boolean;
  /** Same-row "side-step" edge B→T (spec A7). */
  sidestep: boolean;
}

interface Graph {
  ids: string[];
  node: (id: string) => FlowNode;
  edges: GEdge[];
  out: Map<string, GEdge[]>;
  inn: Map<string, GEdge[]>;
  /** Side-step node B → its target T. */
  sidestepOf: Map<string, string>;
}

function buildGraph(doc: FlowDocument): Graph {
  const ids = [...doc.nodes.keys()];
  const edges: GEdge[] = [];
  const out = new Map<string, GEdge[]>(ids.map(id => [id, []]));
  const inn = new Map<string, GEdge[]>(ids.map(id => [id, []]));
  doc.edges.forEach((e, i) => {
    if (!doc.nodes.has(e.from) || !doc.nodes.has(e.to)) return;
    const ge: GEdge = { i, e, from: e.from, to: e.to, back: false, sidestep: false };
    edges.push(ge);
    if (e.from === e.to) return;
    out.get(e.from)!.push(ge);
    inn.get(e.to)!.push(ge);
  });

  // Back-edges: DFS from roots in declaration order.
  const state = new Map<string, 1 | 2>();
  const visit = (root: string) => {
    const stack: Array<{ id: string; k: number }> = [{ id: root, k: 0 }];
    state.set(root, 1);
    while (stack.length) {
      const top = stack[stack.length - 1];
      const outs = out.get(top.id)!;
      if (top.k >= outs.length) { state.set(top.id, 2); stack.pop(); continue; }
      const ge = outs[top.k++];
      const s = state.get(ge.to);
      if (s === 1) ge.back = true;
      else if (!s) { state.set(ge.to, 1); stack.push({ id: ge.to, k: 0 }); }
    }
  };
  for (const id of ids) if (inn.get(id)!.length === 0 && !state.has(id)) visit(id);
  for (const id of ids) if (!state.has(id)) visit(id);

  // Side-step pattern (A7): D→B, D→T, B→T where B has no other edges.
  const sidestepOf = new Map<string, string>();
  for (const d of ids) {
    if (doc.nodes.get(d)!.shape !== 'decision') continue;
    const kids = out.get(d)!.filter(x => !x.back).map(x => x.to);
    for (const b of kids) {
      const bIn = inn.get(b)!, bOut = out.get(b)!;
      if (bIn.length !== 1 || bOut.length !== 1 || bOut[0].back) continue;
      const t = bOut[0].to;
      if (t === b || !kids.includes(t) || sidestepOf.has(b)) continue;
      if ([...sidestepOf.values()].includes(t) && [...sidestepOf.entries()].some(([bb, tt]) => tt === t && inn.get(bb)![0].from === d)) continue;
      sidestepOf.set(b, t);
      bOut[0].sidestep = true;
    }
  }

  return { ids, node: id => doc.nodes.get(id)!, edges, out, inn, sidestepOf };
}

// ── ranks ─────────────────────────────────────────────────────────────

function assignRanks(g: Graph): Map<string, number> {
  const rank = new Map<string, number>();
  const indeg = new Map<string, number>();
  for (const id of g.ids) indeg.set(id, g.inn.get(id)!.filter(e => !e.back).length);
  const queue = g.ids.filter(id => indeg.get(id) === 0);
  for (const id of queue) rank.set(id, 0);
  while (queue.length) {
    const u = queue.shift()!;
    for (const e of g.out.get(u)!) {
      if (e.back) continue;
      const minlen = e.sidestep ? 0 : 1;
      rank.set(e.to, Math.max(rank.get(e.to) ?? 0, rank.get(u)! + minlen));
      indeg.set(e.to, indeg.get(e.to)! - 1);
      if (indeg.get(e.to) === 0) queue.push(e.to);
    }
  }
  for (const id of g.ids) if (!rank.has(id)) rank.set(id, 0);
  // Nodes with no edges at all sit on a last row of their own.
  const lonely = g.ids.filter(id => g.inn.get(id)!.length === 0 && g.out.get(id)!.length === 0);
  if (lonely.length < g.ids.length) {
    const last = Math.max(...g.ids.filter(id => !lonely.includes(id)).map(id => rank.get(id)!)) + 1;
    for (const id of lonely) rank.set(id, last);
  }
  // A side-stepped node sits on its target's row.
  for (const [b, t] of g.sidestepOf) rank.set(b, rank.get(t)!);
  return rank;
}

/** First and last row of each group, in group order; groups with no placed child are skipped. */
function groupRows(doc: FlowDocument, rank: Map<string, number>): { members: Set<string>; min: number; max: number }[] {
  const out: { members: Set<string>; min: number; max: number }[] = [];
  for (const grp of doc.groups) {
    const ids = grp.children.filter(id => rank.has(id));
    if (!ids.length) continue;
    const rs = ids.map(id => rank.get(id)!);
    out.push({ members: new Set(ids), min: Math.min(...rs), max: Math.max(...rs) });
  }
  return out;
}

/**
 * Give each group its own band of rows (issue #71). A group whose first row
 * falls inside an earlier group's rows moves down, with everything below it
 * that isn't in an earlier group, so group boxes never overlap. Forward edges
 * are then re-relaxed so every target still sits below its source.
 */
function bandGroups(doc: FlowDocument, g: Graph, rank: Map<string, number>): void {
  if (doc.groups.length < 2) return;
  const span = (members: string[]) => {
    const rs = members.map(id => rank.get(id)!);
    return { min: Math.min(...rs), max: Math.max(...rs) };
  };
  const groups = doc.groups
    .map(grp => grp.children.filter(id => rank.has(id)))
    .filter(m => m.length > 0)
    .sort((a, b) => span(a).min - span(b).min);
  const placed = new Set<string>();
  for (let i = 0; i < groups.length; i++) {
    const { min } = span(groups[i]);
    let need = 0;
    for (let j = 0; j < i; j++) need = Math.max(need, span(groups[j]).max - min + 1);
    if (need > 0) {
      for (const id of g.ids) if (!placed.has(id) && rank.get(id)! >= min) rank.set(id, rank.get(id)! + need);
      relaxRanks(g, rank);
    }
    for (const id of groups[i]) placed.add(id);
  }
}

/** Push targets down until every forward edge goes at least one row down (side-steps: same row). */
function relaxRanks(g: Graph, rank: Map<string, number>): void {
  for (let pass = 0; pass < g.ids.length; pass++) {
    let changed = false;
    for (const e of g.edges) {
      if (e.back) continue;
      const want = rank.get(e.from)! + (e.sidestep ? 0 : 1);
      if (rank.get(e.to)! < want) { rank.set(e.to, want); changed = true; }
    }
    if (!changed) return;
  }
}

// ── columns: tidy tree with per-row contours ─────────────────────────

/**
 * Left and right extent of a row, and the group of the box at each end
 * ('' = not in a group, undefined = an edge drop, not a box).
 */
type Span = [number, number, string?, string?];
type Spans = Map<number, Span>;
/** Per-row extents of a subtree: everything (boxes + edge drops), and boxes only. */
interface Contour { full: Spans; box: Spans }

function addSpan(c: Spans, r: number, l: number, rr: number, gl?: string, gr?: string): void {
  const cur = c.get(r);
  c.set(r, cur
    ? [Math.min(cur[0], l), Math.max(cur[1], rr), l < cur[0] ? gl : cur[2], rr > cur[1] ? gr : cur[3]]
    : [l, rr, gl, gr]);
}

function mergeContour(into: Contour, c: Contour, dx: number): void {
  for (const [r, [l, rr, gl, gr]] of c.full) addSpan(into.full, r, l + dx, rr + dx, gl, gr);
  for (const [r, [l, rr, gl, gr]] of c.box) addSpan(into.box, r, l + dx, rr + dx, gl, gr);
}

/**
 * Offset that puts `child` just West (dir -1) or East (+1) of `base`.
 * Same row: everything keeps COL_GAP apart. Adjacent rows: boxes keep
 * COL_GAP apart too, so each column has a clear corridor beside it for
 * edges that drop past the next row. Where a group's border falls between two
 * boxes, `groupGap` is added, so lines fit beside the group.
 */
function packOffset(base: Contour, child: Contour, dir: -1 | 1): number {
  let off = dir < 0 ? Infinity : -Infinity;
  const fit = (b: Span | undefined, c: Span) => {
    if (!b) return;
    const [gb, gc] = dir < 0 ? [b[2], c[3]] : [b[3], c[2]];
    const gap = colGap + (gb !== undefined && gc !== undefined && gb !== gc ? groupGap : 0);
    off = dir < 0 ? Math.min(off, b[0] - gap - c[1]) : Math.max(off, b[1] + gap - c[0]);
  };
  for (const [r, c] of child.full) fit(base.full.get(r), c);
  for (const [r, c] of child.box) { fit(base.box.get(r - 1), c); fit(base.box.get(r + 1), c); }
  if (!Number.isFinite(off)) {
    let edge = dir < 0 ? Infinity : -Infinity;
    for (const [, [l, r]] of base.full) edge = dir < 0 ? Math.min(edge, l) : Math.max(edge, r);
    let half = 0;
    for (const [, [l, r]] of child.full) half = Math.max(half, dir < 0 ? r : -l);
    off = dir < 0 ? edge - colGap - half : edge + colGap + half;
  }
  return off;
}

type Slot = 'down' | 'W' | 'E';

function isNo(e: FlowEdge): boolean {
  const c = (e.condition ?? '').toLowerCase();
  return c === 'no' || c === 'false';
}
function isYes(e: FlowEdge): boolean {
  const c = (e.condition ?? '').toLowerCase();
  return c === 'yes' || c === 'true';
}

function treeParents(g: Graph, rank: Map<string, number>): Map<string, GEdge> {
  const parent = new Map<string, GEdge>();
  for (const id of g.ids) {
    const cands = g.inn.get(id)!.filter(e => !e.back && !e.sidestep);
    if (cands.length === 0) continue;
    let best = cands[0];
    for (const e of cands) if (rank.get(e.from)! > rank.get(best.from)!) best = e;
    parent.set(id, best);
  }
  return parent;
}

/**
 * Slot for each tree child. `right` is set for TB diagrams (issue #78):
 * side branches open East, so Start stays at the top left. LR, RL and BT are
 * placed in the same TB space and keep the old West-first sides.
 */
function childSlots(g: Graph, id: string, kids: GEdge[], right: boolean): Map<string, Slot> {
  const side: Slot = right ? 'E' : 'W';
  const slots = new Map<string, Slot>();
  if (kids.length === 0) return slots;
  const isDecision = g.node(id).shape === 'decision';
  if (!isDecision) {
    kids.forEach((k, i) => slots.set(k.to, i === 0 ? 'down' : 'E'));
    return slots;
  }
  // Side-step pairs first: T goes down, B goes to the side of its label.
  for (const k of kids) {
    const t = g.sidestepOf.get(k.to);
    if (t && kids.some(x => x.to === t)) {
      slots.set(t, 'down');
      slots.set(k.to, right ? 'E' : (isYes(k.e) ? 'E' : 'W'));
    }
  }
  const rest = kids.filter(k => !slots.has(k.to));
  const downTaken = () => [...slots.values()].includes('down');
  if (kids.length === 1) { slots.set(kids[0].to, 'down'); return slots; }
  const yes = rest.find(k => isYes(k.e));
  if (yes && !downTaken()) slots.set(yes.to, 'down');
  for (const k of rest) if (!slots.has(k.to) && isNo(k.e)) slots.set(k.to, side);
  for (const k of rest) {
    if (slots.has(k.to)) continue;
    if (!downTaken()) { slots.set(k.to, 'down'); continue; }
    const used = [...slots.values()];
    slots.set(k.to, right ? 'E' : (!used.includes('W') ? 'W' : 'E'));
  }
  return slots;
}

function placeTree(doc: FlowDocument, g: Graph, rank: Map<string, number>, right: boolean): void {
  const parent = treeParents(g, rank);
  const children = new Map<string, GEdge[]>(g.ids.map(id => [id, []]));
  for (const ge of g.edges) if (parent.get(ge.to) === ge) children.get(ge.from)!.push(ge);
  const rel = new Map<string, number>(); // x relative to tree parent
  const groupOf = new Map(doc.groups.flatMap(gr => gr.children.map(id => [id, gr.id] as const)));

  const build = (id: string): Contour => {
    const n = g.node(id);
    const r = rank.get(id)!;
    const c: Contour = { full: new Map(), box: new Map() };
    const grp = groupOf.get(id) ?? '';
    addSpan(c.full, r, -n.width! / 2, n.width! / 2, grp, grp);
    addSpan(c.box, r, -n.width! / 2, n.width! / 2, grp, grp);
    const kids = children.get(id)!;
    const slots = childSlots(g, id, kids, right);
    const order: Slot[] = ['down', 'W', 'E'];
    for (const slot of order) {
      for (const k of kids) {
        if (slots.get(k.to) !== slot) continue;
        const kc = build(k.to);
        const kr = rank.get(k.to)!;
        if (slot === 'down') {
          for (let rr = r + 1; rr < kr; rr++) addSpan(kc.full, rr, -STUB_HALF, STUB_HALF);
          rel.set(k.to, 0);
          mergeContour(c, kc, 0);
        } else {
          // The branch leaves the parent's tip on its row and drops down.
          for (let rr = r; rr < kr; rr++) addSpan(kc.full, rr, -STUB_HALF, STUB_HALF);
          const off = packOffset(c, kc, slot === 'W' ? -1 : 1);
          rel.set(k.to, off);
          mergeContour(c, kc, off);
        }
      }
    }
    return c;
  };

  const roots = g.ids.filter(id => !parent.has(id));
  const forest: Contour = { full: new Map(), box: new Map() };
  const rootX = new Map<string, number>();
  for (const root of roots) {
    const c = build(root);
    // A root alone on an empty row (an unconnected node) sits under the first flow.
    const emptyRow = [...c.full.keys()].every(r => !forest.full.has(r));
    const off = forest.full.size === 0 || emptyRow ? 0 : packOffset(forest, c, 1);
    rootX.set(root, off);
    mergeContour(forest, c, off);
  }
  const absX = (id: string): number => {
    const p = parent.get(id);
    return p ? absX(p.from) + rel.get(id)! : rootX.get(id)!;
  };
  for (const id of g.ids) g.node(id).x = absX(id);
}

function placeLanes(doc: FlowDocument, g: Graph, rank: Map<string, number>): void {
  // A lane is a column; two nodes of one lane on one row: push the later down.
  const laneOf = (id: string) => g.node(id).lane ?? '__none__';
  const taken = new Set<string>();
  const order = [...g.ids].sort((a, b) => rank.get(a)! - rank.get(b)!);
  const final = new Map<string, number>();
  const indeg = new Map<string, number>(g.ids.map(id => [id, g.inn.get(id)!.filter(e => !e.back).length]));
  const queue = order.filter(id => indeg.get(id) === 0);
  const seen = new Set<string>();
  while (queue.length) {
    const u = queue.shift()!;
    if (seen.has(u)) continue;
    seen.add(u);
    let r = 0;
    for (const e of g.inn.get(u)!) if (!e.back && final.has(e.from)) r = Math.max(r, final.get(e.from)! + 1);
    while (taken.has(`${laneOf(u)}:${r}`)) r++;
    taken.add(`${laneOf(u)}:${r}`);
    final.set(u, r);
    for (const e of g.out.get(u)!) {
      if (e.back) continue;
      indeg.set(e.to, indeg.get(e.to)! - 1);
      if (indeg.get(e.to)! <= 0) queue.push(e.to);
    }
  }
  for (const id of g.ids) rank.set(id, final.get(id) ?? rank.get(id)!);

  const lanes = doc.lanes.map(l => l.id);
  if (g.ids.some(id => !g.node(id).lane)) lanes.push('__none__');
  let x = 0;
  const laneX = new Map<string, number>();
  for (const l of lanes) {
    const w = Math.max(180, ...g.ids.filter(id => laneOf(id) === l).map(id => g.node(id).width!));
    // The renderer draws each lane's 120px header strip left of its body.
    laneX.set(l, x + LANE_HEADER + w / 2 + 40);
    x += LANE_HEADER + w + 80;
  }
  for (const id of g.ids) g.node(id).x = laneX.get(laneOf(id))!;
}

function placeRows(doc: FlowDocument, g: Graph, rank: Map<string, number>): void {
  const maxRank = Math.max(0, ...rank.values());
  const rowH: number[] = new Array(maxRank + 1).fill(0);
  for (const id of g.ids) rowH[rank.get(id)!] = Math.max(rowH[rank.get(id)!], g.node(id).height!);
  const gap = ROW_GAP + (parseInt(getDirective(doc, 'spacing', '60'), 10) - 60);
  // Extra room above a row where a group starts, for its title strip.
  const groupStarts = new Set(doc.lanes.length ? [] : groupRows(doc, rank).map(gr => gr.min).filter(r => r > 0));
  let y = 0;
  const rowY: number[] = [];
  for (let r = 0; r <= maxRank; r++) {
    if (groupStarts.has(r)) y += GROUP_GAP;
    if (rowH[r] === 0) { rowY.push(y); continue; }
    rowY.push(y + rowH[r] / 2);
    y += rowH[r] + gap;
  }
  for (const id of g.ids) g.node(id).y = rowY[rank.get(id)!];
}

function normalize(doc: FlowDocument): void {
  let minX = Infinity, minY = Infinity;
  for (const n of doc.nodes.values()) {
    minX = Math.min(minX, n.x! - n.width! / 2);
    minY = Math.min(minY, n.y! - n.height! / 2);
  }
  const ox = doc.lanes.length ? 40 : 40 - minX;  // lanes already start at their header
  const oy = (doc.lanes.length ? 80 : 40) - minY;
  for (const n of doc.nodes.values()) { n.x = Math.round(n.x! + ox); n.y = Math.round(n.y! + oy); }
}

function layoutLanes(doc: FlowDocument, dir: Direction): void {
  if (!doc.lanes.length) return;
  const nodes = [...doc.nodes.values()];
  const minY = Math.min(...nodes.map(n => n.y! - n.height! / 2));
  const maxY = Math.max(...nodes.map(n => n.y! + n.height! / 2));
  for (const lane of doc.lanes) {
    const kids = lane.children.map(id => doc.nodes.get(id)).filter(Boolean) as FlowNode[];
    if (!kids.length) continue;
    const w = Math.max(180, ...kids.map(n => n.width!)) + 80;
    lane.x = kids[0].x; lane.width = w;
    lane.height = maxY - minY + 80;
    lane.y = minY - 40 + lane.height / 2;
  }
  void dir;
}

function layoutGroups(doc: FlowDocument): void {
  for (const grp of doc.groups) {
    const kids = grp.children.map(id => doc.nodes.get(id)).filter(Boolean) as FlowNode[];
    if (!kids.length) continue;
    const x0 = Math.min(...kids.map(n => n.x! - n.width! / 2)) - GROUP_PAD;
    const x1 = Math.max(...kids.map(n => n.x! + n.width! / 2)) + GROUP_PAD;
    const y0 = Math.min(...kids.map(n => n.y! - n.height! / 2)) - 40;
    const y1 = Math.max(...kids.map(n => n.y! + n.height! / 2)) + 20;
    grp.x = (x0 + x1) / 2; grp.y = (y0 + y1) / 2; grp.width = x1 - x0; grp.height = y1 - y0;
  }
}

// ── routing ───────────────────────────────────────────────────────────

interface Seg { a: Pt; b: Pt; edge: number; to: string; toSide: Side; from: string; fromSide: Side }

interface SideUse { out: number; in: number }

function boxOf(n: FlowNode, grow = 0): Box {
  return {
    x0: n.x! - n.width! / 2 - grow, x1: n.x! + n.width! / 2 + grow,
    y0: n.y! - n.height! / 2 - grow, y1: n.y! + n.height! / 2 + grow,
  };
}

function segHitsBox(a: Pt, b: Pt, r: Box): boolean {
  const sx0 = Math.min(a.x, b.x), sx1 = Math.max(a.x, b.x);
  const sy0 = Math.min(a.y, b.y), sy1 = Math.max(a.y, b.y);
  return sx1 > r.x0 && sx0 < r.x1 && sy1 > r.y0 && sy0 < r.y1;
}

function simplify(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < 0.5 && Math.abs(last.y - p.y) < 0.5) continue;
    out.push({ x: p.x, y: p.y });
  }
  for (let i = 1; i < out.length - 1;) {
    const a = out[i - 1], b = out[i], c = out[i + 1];
    if ((Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - c.x) < 0.5) || (Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - c.y) < 0.5)) out.splice(i, 1);
    else i++;
  }
  return out;
}

function pathLen(pts: Pt[]): number {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y);
  return s;
}

/** Bends × 1000 + length, without allocating (same as simplify + count). */
function rawBase(pts: Pt[]): number {
  let len = 0, bends = 0, pdx = 0, pdy = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x, dy = pts[i].y - pts[i - 1].y;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    len += Math.abs(dx) + Math.abs(dy);
    const sx = Math.sign(Math.round(dx)), sy = Math.sign(Math.round(dy));
    if ((pdx || pdy) && (sx !== pdx || sy !== pdy)) bends++;
    pdx = sx; pdy = sy;
  }
  return bends * 1000 + len;
}

/** Does the path ever reverse direction onto itself (a 180° turn)? */
function hasReversal(pts: Pt[]): boolean {
  for (let i = 1; i < pts.length - 1; i++) {
    const d1 = { x: Math.sign(pts[i].x - pts[i - 1].x), y: Math.sign(pts[i].y - pts[i - 1].y) };
    const d2 = { x: Math.sign(pts[i + 1].x - pts[i].x), y: Math.sign(pts[i + 1].y - pts[i].y) };
    if (d1.x === -d2.x && d1.y === -d2.y) return true;
  }
  return false;
}

function flowVec(dir: Direction): Pt {
  return dir === 'LR' ? { x: 1, y: 0 } : dir === 'RL' ? { x: -1, y: 0 } : dir === 'BT' ? { x: 0, y: -1 } : { x: 0, y: 1 };
}
function sideFacing(v: Pt): Side {
  return v.x > 0 ? 'E' : v.x < 0 ? 'W' : v.y > 0 ? 'S' : 'N';
}

/** Route every edge into `routes`; returns how many found no clean path. */
function routeAll(doc: FlowDocument, g: Graph, rank: Map<string, number>, dir: Direction, routes: Map<string, RouteResult>): number {
  let failed = 0;
  const radius = parseInt(getDirective(doc, 'corner-radius', '8'), 10);
  // Issue #78 applies to top-to-bottom diagrams without swimlanes only.
  // (tbRight is decided once per layout, see layoutV2.)
  const flow = flowVec(dir);
  const upstream = sideFacing({ x: -flow.x, y: -flow.y });   // N in TB
  const downstream = sideFacing(flow);                         // S in TB
  const nodes = [...doc.nodes.values()];
  const boxes = new Map(nodes.map(n => [n.id, boxOf(n, MARGIN)]));
  const use = new Map<string, Record<Side, SideUse>>();
  for (const n of nodes) use.set(n.id, { N: { out: 0, in: 0 }, S: { out: 0, in: 0 }, E: { out: 0, in: 0 }, W: { out: 0, in: 0 } });
  const segs: Seg[] = [];

  // Track coordinates: row gaps / column gaps / outer channels.
  const xs = new Set<number>(), ys = new Set<number>();
  const all = nodes.map(n => boxOf(n));
  const minX = Math.min(...all.map(b => b.x0)), maxX = Math.max(...all.map(b => b.x1));
  const minY = Math.min(...all.map(b => b.y0)), maxY = Math.max(...all.map(b => b.y1));
  // Tracks beside each group, on all four sides, rounded away from its border.
  // First in the list, so they win ties.
  FRAMES = groupFrames(doc).map(f => f.box);
  for (const f of FRAMES) {
    for (let k = 0; k < 3; k++) {
      const d = GROUP_CLEAR + k * TRACK;
      xs.add(Math.floor(f.x0 - d)); xs.add(Math.ceil(f.x1 + d));
      ys.add(Math.floor(f.y0 - d)); ys.add(Math.ceil(f.y1 + d));
    }
  }
  for (const b of all) {
    for (let k = 0; k < 3; k++) {
      xs.add(b.x0 - colGap / 2 + k * TRACK); xs.add(b.x0 - colGap / 2 - k * TRACK);
      xs.add(b.x1 + colGap / 2 + k * TRACK); xs.add(b.x1 + colGap / 2 - k * TRACK);
      ys.add(b.y0 - ROW_GAP / 2 + k * TRACK); ys.add(b.y0 - ROW_GAP / 2 - k * TRACK);
      ys.add(b.y1 + ROW_GAP / 2 + k * TRACK); ys.add(b.y1 + ROW_GAP / 2 - k * TRACK);
    }
    xs.add((b.x0 + b.x1) / 2); ys.add((b.y0 + b.y1) / 2);
  }
  // Outer channels start clear of every node and every group border.
  const outX0 = Math.min(minX - 32, ...FRAMES.map(f => f.x0 - GROUP_CLEAR)), outX1 = Math.max(maxX + 32, ...FRAMES.map(f => f.x1 + GROUP_CLEAR));
  const outY0 = Math.min(minY - 32, ...FRAMES.map(f => f.y0 - GROUP_CLEAR)), outY1 = Math.max(maxY + 32, ...FRAMES.map(f => f.y1 + GROUP_CLEAR));
  OUTER_X = []; OUTER_Y = [];
  for (let k = 0; k < 8; k++) {
    OUTER_X.push(Math.round(outX0 - k * TRACK), Math.round(outX1 + k * TRACK));
    OUTER_Y.push(Math.round(outY0 - k * TRACK), Math.round(outY1 + k * TRACK));
  }
  for (const x of OUTER_X) xs.add(x);
  for (const y of OUTER_Y) ys.add(y);
  const XS = [...new Set([...xs].map(Math.round))], YS = [...new Set([...ys].map(Math.round))];
  XS_ALL = XS;

  const posOf = (id: string) => {
    const n = g.node(id);
    return dir === 'LR' || dir === 'RL' ? n.x! * flow.x : n.y! * flow.y;
  };

  // Routing order: tree-ish straight edges first, then side-steps, then
  // forward merges by span, then back-edges.
  const order = g.edges.filter(e => e.from !== e.to).slice().sort((a, b) => {
    const cls = (e: GEdge) => e.back ? 3 : e.sidestep ? 1 : (Math.abs(g.node(e.from).x! - g.node(e.to).x!) < 1 && Math.abs(g.node(e.from).y! - g.node(e.to).y!) > 0) || (Math.abs(g.node(e.from).y! - g.node(e.to).y!) < 1) ? 0 : 2;
    const d = cls(a) - cls(b);
    if (d) return d;
    const span = (e: GEdge) => Math.abs(rank.get(e.to)! - rank.get(e.from)!);
    return span(a) - span(b) || a.i - b.i;
  });

  const results = new Map<number, Pt[]>();
  const sidesOf = new Map<number, [Side, Side]>();

  for (const ge of order) {
    const from = g.node(ge.from), to = g.node(ge.to);
    const forward = posOf(ge.to) > posOf(ge.from) + 1;
    let best: { pts: Pt[]; cost: number; s: Side; t: Side } | null = null;
    // Score every side pair first, then search the cheapest pairs first so
    // the bound prunes the rest early.
    const pairs: Array<{ s: Side; t: Side; cost: number; est: number }> = [];
    const pf = { x: from.x!, y: from.y! }, pt = { x: to.x!, y: to.y! };
    for (const s of SIDES) {
      if (from.shape === 'decision' && s === upstream) continue;
      const su = use.get(from.id)![s];
      let sideCost = 0;
      if (su.in > 0) sideCost += 5000;
      // A4 exception (TB, issue #78): a decision with three or more branches
      // sends the first down and the rest out of the East tip on one shared
      // line, so a further East exit may join a branch already leaving there.
      const sharedEast = tbRight && from.shape === 'decision' && s === 'E' &&
        g.out.get(from.id)!.filter(x => !x.back).length >= 3 &&
        segs.some(q => q.from === from.id && q.fromSide === 'E' && !g.edges[q.edge].back);
      if (su.out > 0 && !sharedEast) sideCost += 4000;
      if (s === upstream && forward) sideCost += 2500;
      if (from.shape === 'decision' && isNo(ge.e) && s === downstream && !ge.sidestep) sideCost += 300;
      // A8: `no` leaves West unless its target lies to the East.
      // In TB (issue #78) `no` leaves East unless its target lies to the West.
      if (from.shape === 'decision' && isNo(ge.e) && (tbRight
          ? s === 'W' && to.x! >= from.x! - 1
          : s === 'E' && to.x! <= from.x! + 1)) sideCost += 150;
      for (const t of SIDES) {
        const tu = use.get(to.id)![t];
        let cost = sideCost;
        if (tu.out > 0) cost += 5000;
        if (tu.in > 0) cost += 900;
        if (forward && t === downstream) cost += 2500;
        if (to.shape === 'decision' && t !== upstream) cost += 400;
        // Rough guess of the path's own cost: does s face the target, t the source?
        const faces = (side: Side, a: Pt, b: Pt) => VEC[side].x * (b.x - a.x) + VEC[side].y * (b.y - a.y) > 0;
        const est = cost + (faces(s, pf, pt) ? 0 : 1000) + (faces(t, pt, pf) ? 0 : 1000);
        pairs.push({ s, t, cost, est });
      }
    }
    pairs.sort((a, b) => a.est - b.est);
    for (const { s, t, cost: c0 } of pairs) {
      let cost = c0;
      if (best && cost >= best.cost) continue;
      const cand = bestPath(from, to, s, t, ge, XS, YS, boxes, segs, nodes, best ? best.cost - cost : undefined);
      if (!cand) continue;
      cost += cand.cost;
      if (!best || cost < best.cost) best = { pts: cand.pts, cost, s, t };
    }
    let pts: Pt[];
    if (best) {
      pts = best.pts;
      use.get(from.id)![best.s].out++;
      use.get(to.id)![best.t].in++;
      sidesOf.set(ge.i, [best.s, best.t]);
    } else {
      failed++;
      // No clean candidate: fall back to a plain Z between the facing ports.
      const p = getPortForNodeShape(from, downstream), q = getPortForNodeShape(to, upstream);
      const mid = (p.y + q.y) / 2;
      pts = simplify([p, { x: p.x, y: mid }, { x: q.x, y: mid }, q]);
      sidesOf.set(ge.i, [downstream, upstream]);
    }
    results.set(ge.i, pts);
    const [fs, ts] = sidesOf.get(ge.i)!;
    if (best) for (let k = 1; k < pts.length; k++) segs.push({ a: pts[k - 1], b: pts[k], edge: ge.i, to: ge.to, toSide: ts, from: ge.from, fromSide: fs });
  }

  // Self-loops: out the E side, over the top, into N center.
  for (const ge of g.edges) {
    if (ge.from !== ge.to) continue;
    const n = g.node(ge.from), b = boxOf(n);
    const side: Side = use.get(n.id)!.E.out + use.get(n.id)!.E.in === 0 ? 'E' : 'W';
    const p = getPortForNodeShape(n, side), q = getPortForNodeShape(n, upstream === 'N' ? 'N' : upstream);
    const ox = side === 'E' ? b.x1 + 28 : b.x0 - 28;
    const pts = [p, { x: ox, y: p.y }, { x: ox, y: b.y0 - 28 }, { x: q.x, y: b.y0 - 28 }, q];
    results.set(ge.i, simplify(pts));
    sidesOf.set(ge.i, [side, 'N']);
  }

  // A6 tidy merges: when several edges land on one side of a node, the one
  // with the longest final run keeps the arrow; the others stop where they
  // meet its line (a T-join), so no two lines run on top of each other.
  const joined = new Set<number>();
  const groups = new Map<string, number[]>();
  for (const ge of g.edges) {
    if (ge.from === ge.to || !results.has(ge.i)) continue;
    const key = `${ge.to}:${sidesOf.get(ge.i)![1]}`;
    groups.set(key, [...(groups.get(key) ?? []), ge.i]);
  }
  const lastRun = (p: Pt[]) => Math.abs(p[p.length - 1].x - p[p.length - 2].x) + Math.abs(p[p.length - 1].y - p[p.length - 2].y);
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const trunkI = members.reduce((a, b) => lastRun(results.get(b)!) > lastRun(results.get(a)!) ? b : a);
    const trunk = results.get(trunkI)!;
    for (const i of members) {
      if (i === trunkI) continue;
      const cut = joinPoint(results.get(i)!, trunk);
      if (cut) { results.set(i, cut); joined.add(i); }
    }
  }

  for (const ge of g.edges) {
    const pts = results.get(ge.i);
    if (!pts) continue;
    const text = ge.e.label ?? ge.e.condition;
    routes.set(edgeId(ge.i, ge.e), {
      ...(joined.has(ge.i) ? { noArrow: true } : {}),
      pathData: waypointsToRoundedPath(pts, radius),
      labelPosition: text ? placeLabel(pts, text, !!ge.e.condition, segs, nodes, (minX + maxX) / 2, boxOf(g.node(ge.from)), groupFrames(doc),
        // A4 exception (TB, issue #78): branches sharing the line out of a
        // decision's East tip carry their label beside their own drop.
        tbRight && pts.length >= 3 && pts[0].y === pts[1].y && pts[1].x === pts[2].x &&
        g.edges.some(o => o !== ge && o.from === ge.from && results.has(o.i) &&
          Math.abs(results.get(o.i)![0].x - pts[0].x) < 0.5 && Math.abs(results.get(o.i)![0].y - pts[0].y) < 0.5 &&
          (onPath(pts[1], results.get(o.i)!) || onPath(results.get(o.i)![1], pts)))) : pts[0],
      waypoints: pts.map(p => ({ x: p.x, y: p.y })),
      yieldOnCross: ge.e.retry === true,
    });
  }
  if (getDirective(doc, 'line-jumps', 'on').toLowerCase() !== 'off') applyLineJumps(doc, routes, radius);
  return failed;
}

function onSeg(p: Pt, a: Pt, b: Pt): boolean {
  const eps = 0.5;
  if (Math.abs(a.x - b.x) < eps) return Math.abs(p.x - a.x) < eps && p.y >= Math.min(a.y, b.y) - eps && p.y <= Math.max(a.y, b.y) + eps;
  return Math.abs(p.y - a.y) < eps && p.x >= Math.min(a.x, b.x) - eps && p.x <= Math.max(a.x, b.x) + eps;
}
function onPath(p: Pt, path: Pt[]): boolean {
  for (let i = 1; i < path.length; i++) if (onSeg(p, path[i - 1], path[i])) return true;
  return false;
}

/**
 * Cut `pts` where it first meets `trunk` for good: the returned path ends on
 * the trunk's line, and everything after that point (which ran along the
 * trunk) is dropped. Null when the two paths do not share their last stretch.
 */
function joinPoint(pts: Pt[], trunk: Pt[]): Pt[] | null {
  let k = pts.length - 1;
  if (!onPath(pts[k], trunk)) return null;
  while (k > 0 && onPath(pts[k - 1], trunk)) k--;
  if (k === 0) return null;                 // the whole path is the trunk
  const a = pts[k - 1], b = pts[k];
  // Walk from b back toward a while still on the trunk; stop at the first gap.
  const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
  const dx = Math.sign(a.x - b.x), dy = Math.sign(a.y - b.y);
  let t = 0;
  while (t + 1 <= len && onPath({ x: b.x + dx * (t + 1), y: b.y + dy * (t + 1) }, trunk)) t++;
  const cut = { x: b.x + dx * t, y: b.y + dy * t };
  const out = [...pts.slice(0, k), cut];
  return out.length >= 2 && pathLen(out) < pathLen(pts) ? simplify(out) : null;
}

/** Tracks for the middle leg: those spanning a..b (plus a little), and the outer ones. */
function around(vals: number[], a: number, b: number): number[] {
  const lo = Math.min(a, b) - 4 * TRACK, hi = Math.max(a, b) + 4 * TRACK;
  const sorted = [...vals].sort((x, y) => x - y);
  return [...sorted.slice(0, 3), ...sorted.filter(v => v >= lo && v <= hi), ...sorted.slice(-3)];
}

/** The k track coordinates closest to `base` on the `d` side of it. */
function nearest(vals: number[], base: number, d: number, k: number, min = MARGIN): number[] {
  const ok = vals.filter(v => (v - base) * d >= min).sort((a, b) => Math.abs(a - base) - Math.abs(b - base));
  // The closest distinct tracks, plus every outer-channel track.
  const out: number[] = [];
  for (const v of ok) {
    if (out.length >= k) break;
    if (out.every(o => Math.abs(o - v) >= TRACK / 2)) out.push(v);
  }
  const outer = vals === XS_ALL ? OUTER_X : OUTER_Y;
  for (const v of outer) if ((v - base) * d >= min && !out.includes(v)) out.push(v);
  return out;
}

let XS_ALL: number[] = [];
let OUTER_X: number[] = [], OUTER_Y: number[] = [];
/** Group boxes of the document being routed. */
let FRAMES: Box[] = [];

/** Cheapest clean orthogonal path from side s of `from` to side t of `to`. */
function bestPath(
  from: FlowNode, to: FlowNode, s: Side, t: Side, ge: GEdge,
  XS: number[], YS: number[], boxes: Map<string, Box>, segs: Seg[], nodes: FlowNode[], bound?: number,
): { pts: Pt[]; cost: number } | null {
  const P = getPortForNodeShape(from, s), Q = getPortForNodeShape(to, t);
  P.x = Math.round(P.x); P.y = Math.round(P.y); Q.x = Math.round(Q.x); Q.y = Math.round(Q.y);
  const dp = VEC[s], dq = VEC[t];
  const beyond = (v: number, base: number, d: number) => (v - base) * d >= MARGIN;
  const into = (v: number, base: number, d: number) => (v - base) * d >= ENTRY_MIN;
  const cands: Pt[][] = [];
  const ph = dp.x !== 0, qh = dq.x !== 0;
  if (ph && qh) {
    if (P.y === Q.y && dp.x === -dq.x && (Q.x - P.x) * dp.x > 0) cands.push([P, Q]);
    for (const x of XS) if (beyond(x, P.x, dp.x) && into(x, Q.x, dq.x)) cands.push([P, { x, y: P.y }, { x, y: Q.y }, Q]);
    // Out, across a row gap, back in (3 bends).
    const X2 = nearest(XS, Q.x, dq.x, 4, ENTRY_MIN), MID = around(YS, P.y, Q.y);
    for (const x1 of nearest(XS, P.x, dp.x, 4)) {
      for (const y of MID) for (const x2 of X2) {
        cands.push([P, { x: x1, y: P.y }, { x: x1, y }, { x: x2, y }, { x: x2, y: Q.y }, Q]);
      }
    }
  } else if (!ph && !qh) {
    if (P.x === Q.x && dp.y === -dq.y && (Q.y - P.y) * dp.y > 0) cands.push([P, Q]);
    for (const y of YS) if (beyond(y, P.y, dp.y) && into(y, Q.y, dq.y)) cands.push([P, { x: P.x, y }, { x: Q.x, y }, Q]);
    const Y2 = nearest(YS, Q.y, dq.y, 4, ENTRY_MIN), MID = around(XS, P.x, Q.x);
    for (const y1 of nearest(YS, P.y, dp.y, 4)) {
      for (const x of MID) for (const y2 of Y2) {
        cands.push([P, { x: P.x, y: y1 }, { x, y: y1 }, { x, y: y2 }, { x: Q.x, y: y2 }, Q]);
      }
    }
  } else if (ph && !qh) {
    if (beyond(Q.x, P.x, dp.x) && into(P.y, Q.y, dq.y)) cands.push([P, { x: Q.x, y: P.y }, Q]);
    const YQ = nearest(YS, Q.y, dq.y, 8, ENTRY_MIN);
    for (const x of nearest(XS, P.x, dp.x, 8)) {
      for (const y of YQ) cands.push([P, { x, y: P.y }, { x, y }, { x: Q.x, y }, Q]);
    }
  } else {
    if (into(P.x, Q.x, dq.x) && beyond(Q.y, P.y, dp.y)) cands.push([P, { x: P.x, y: Q.y }, Q]);
    const XQ = nearest(XS, Q.x, dq.x, 8, ENTRY_MIN);
    for (const y of nearest(YS, P.y, dp.y, 8)) {
      for (const x of XQ) cands.push([P, { x: P.x, y }, { x, y }, { x, y: Q.y }, Q]);
    }
  }

  // Branch and bound: extra costs are never negative, so once a
  // candidate's base cost reaches the best total, nothing later can win.
  const scored = cands.map(raw => ({ raw, base: rawBase(raw) })).sort((a, b) => a.base - b.base);
  let best: { pts: Pt[]; cost: number } | null = null;
  for (const { raw, base } of scored) {
    if (best && base >= best.cost) break;
    const pts = simplify(raw);
    if (bound !== undefined && base >= bound) break;
    if (pts.length < 2 || hasReversal(pts)) continue;
    const c = evaluate(pts, from, to, ge, boxes, segs, nodes);
    if (c === null) continue;
    if (!best || base + c < best.cost) best = { pts, cost: base + c };
  }
  return best;
}

/** Extra cost of a candidate, or null when it breaks a hard rule. */
function evaluate(pts: Pt[], from: FlowNode, to: FlowNode, ge: GEdge, boxes: Map<string, Box>, segs: Seg[], nodes: FlowNode[]): number | null {
  const last = pts.length - 2;
  for (let i = 0; i <= last; i++) {
    const a = pts[i], b = pts[i + 1];
    for (const n of nodes) {
      if (i === 0 && n.id === from.id) continue;
      if (i === last && n.id === to.id) continue;
      if (segHitsBox(a, b, boxes.get(n.id)!)) return null;
    }
    // Terminal segments must clear the far end's box except at the port.
    if (i === 0 && last > 0 && segHitsBox(a, b, boxes.get(to.id)!) && to.id !== from.id) return null;
  }
  let cost = 0;
  for (let i = 0; i <= last; i++) {
    const a = pts[i], b = pts[i + 1];
    const h = a.y === b.y;
    if (crowdsGroup(a, b)) cost += NEAR_GROUP;
    if (FRAMES.some(f => runsBeside(a, b, f, 0, COL_GAP)) && nodes.some(n => runsBeside(a, b, boxOf(n), 0, TRACK))) cost += NEAR_BOX;
    for (const s of segs) {
      const sh = s.a.y === s.b.y;
      if (h === sh) {
        // Parallel: too close and overlapping is forbidden (unless a join).
        const d = h ? Math.abs(a.y - s.a.y) : Math.abs(a.x - s.a.x);
        if (d >= PARALLEL_MIN) continue;
        const lo = h ? Math.max(Math.min(a.x, b.x), Math.min(s.a.x, s.b.x)) : Math.max(Math.min(a.y, b.y), Math.min(s.a.y, s.b.y));
        const hi = h ? Math.min(Math.max(a.x, b.x), Math.max(s.a.x, s.b.x)) : Math.min(Math.max(a.y, b.y), Math.max(s.a.y, s.b.y));
        if (hi - lo <= 0) continue;
        if (s.to === ge.to && d < 0.5) { cost += 200; continue; }  // join into the same target
        if (s.from === ge.from && d < 0.5) { cost += 200; continue; }  // fan out of an overloaded port
        return null;
      }
      // Perpendicular crossing in both interiors.
      const H = h ? [a, b] : [s.a, s.b], V = h ? [s.a, s.b] : [a, b];
      const y = H[0].y, x = V[0].x;
      if (x > Math.min(H[0].x, H[1].x) + 0.5 && x < Math.max(H[0].x, H[1].x) - 0.5 &&
          y > Math.min(V[0].y, V[1].y) + 0.5 && y < Math.max(V[0].y, V[1].y) - 0.5) cost += 600;
    }
  }
  return cost;
}

/** Does a..b run along a side of `r`, between `from` and `to` px outside it? */
function runsBeside(a: Pt, b: Pt, r: Box, from: number, to: number): boolean {
  const h = a.y === b.y;
  const gap = h ? Math.max(r.y0 - a.y, a.y - r.y1) : Math.max(r.x0 - a.x, a.x - r.x1);
  if (gap < from || gap >= to) return false;
  return h
    ? Math.max(a.x, b.x) > r.x0 && Math.min(a.x, b.x) < r.x1
    : Math.max(a.y, b.y) > r.y0 && Math.min(a.y, b.y) < r.y1;
}

/** Is a..b too close to a group's border? Lines inside the box keep MARGIN from it. */
function crowdsGroup(a: Pt, b: Pt): boolean {
  return FRAMES.some(f => runsBeside(a, b, f, 0.5 - MARGIN, GROUP_CLEAR - 0.5));
}

/** How many routes have a stretch that crowds a group. */
function crowdedLines(routes: Map<string, RouteResult>): number {
  return [...routes.values()].filter(({ waypoints: p = [] }) => p.some((b, i) => i > 0 && crowdsGroup(p[i - 1], b))).length;
}

// ── labels ────────────────────────────────────────────────────────────

/** Group boxes with their title strip, so labels stay off borders and titles. */
function groupFrames(doc: FlowDocument): { box: Box; header: Box }[] {
  return doc.groups.filter(gr => gr.x !== undefined && gr.width).map(gr => {
    const box = { x0: gr.x! - gr.width! / 2, x1: gr.x! + gr.width! / 2, y0: gr.y! - gr.height! / 2, y1: gr.y! + gr.height! / 2 };
    return { box, header: { ...box, y1: box.y0 + 32 } };
  });
}

function placeLabel(pts: Pt[], text: string, isCondition: boolean, segs: Seg[], nodes: FlowNode[], centerX: number, srcBox?: Box, frames: { box: Box; header: Box }[] = [], onDrop = false): Pt {
  const w = text.length * 7.5 + 12, h = 20;
  const clear = (c: Pt) => {
    const r: Box = { x0: c.x - w / 2, x1: c.x + w / 2, y0: c.y - h / 2, y1: c.y + h / 2 };
    if (nodes.some(n => segHitsBox({ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y1 }, boxOf(n, 2)))) return false;
    for (const f of frames) {
      const hits = (b: Box) => r.x1 > b.x0 && r.x0 < b.x1 && r.y1 > b.y0 && r.y0 < b.y1;
      const inside = r.x0 > f.box.x0 + 4 && r.x1 < f.box.x1 - 4 && r.y0 > f.box.y0 + 4 && r.y1 < f.box.y1 - 4;
      if (hits(f.header) || (hits(f.box) && !inside)) return false;   // on a title strip or a border
    }
    return !segs.some(s => segHitsBox(s.a, s.b, r));
  };
  const along = (a: Pt, b: Pt, dist: number): Pt[] => {
    const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    const t = Math.min(dist, Math.max(len / 2, Math.min(dist, len - 4)));
    const dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
    const p = { x: a.x + dx * t, y: a.y + dy * t };
    if (dy !== 0) {
      const right = { x: p.x + w / 2 + 6, y: p.y }, left = { x: p.x - w / 2 - 6, y: p.y };
      return p.x > centerX ? [left, right] : [right, left];
    }
    return [{ x: p.x, y: p.y - h / 2 - 3 }, { x: p.x, y: p.y + h / 2 + 3 }];
  };
  const tries: Pt[] = [];
  if (onDrop) {
    for (const d of [18, 40, 64]) tries.push(...along(pts[1], pts[2], d));
  } else if (isCondition) {
    const a = pts[0], b = pts[1];
    // Start counting from the source's bounding box, not a diamond's tip.
    const inset = srcBox ? (a.x === b.x ? 0 : Math.max(0, b.x > a.x ? srcBox.x1 - a.x : a.x - srcBox.x0)) : 0;
    const dist = a.x === b.x ? 18 : inset + w / 2 + 6;
    const len0 = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    // Too short to hold the label beside it: label the next leg instead.
    if (a.y === b.y && len0 < inset + w + 6 && pts.length > 2) {
      for (const d of [18, 40, 64]) tries.push(...along(b, pts[2], d));
    } else {
      for (const d of [dist, dist + 24, dist + 48, ...(frames.length ? [dist + 72, dist + 96] : [])]) tries.push(...along(a, b, d));
    }
  } else {
    let li = 0, ll = -1;
    for (let i = 1; i < pts.length; i++) {
      const l = Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y);
      if (l > ll) { ll = l; li = i; }
    }
    tries.push(...along(pts[li - 1], pts[li], ll / 2));
  }
  for (const c of tries) if (clear(c)) return c;
  // Fall back to sitting on the line (the renderer paints a background).
  const a = pts[0], b = pts[1];
  const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
  const t = Math.min(isCondition ? 18 : len / 2, len / 2);
  return { x: a.x + Math.sign(b.x - a.x) * t, y: a.y + Math.sign(b.y - a.y) * t };
}
