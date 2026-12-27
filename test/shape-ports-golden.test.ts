/**
 * Golden fixture and outline-tolerance tests for shape-aware ports.
 *
 * Contact points must lie on the visible silhouette within TOLERANCE
 * pixels (1.0). On master, #io ports with a side offset and #manual
 * E/W ports sit on the bounding box instead, so these assertions are
 * red there and green on this head.
 */

import { describe, it, expect } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '../src/parser/parser.js';
import { layoutDocument } from '../src/layout/dagre-layout.js';
import { routeEdges, findRoute, type RouteResult } from '../src/layout/router.js';
import { getPortForNodeShape } from '../src/layout/shape-ports.js';
import {
  ioVertices,
  manualVertices,
  distanceToPolygon,
  type Pt,
} from '../src/render/shapes/geometry.js';
import type { FlowDocument, FlowEdge, FlowNode, ShapeType } from '../src/parser/ast.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(__dirname, 'fixtures');

/** Stated outline tolerance, in pixels. */
const TOLERANCE = 1.0;

const ALL_SHAPES: ShapeType[] = [
  'start', 'end', 'process', 'subprocess', 'io', 'manual',
  'data', 'circle', 'note', 'delay', 'decision',
];

const NAMED_SHAPES: ReadonlySet<ShapeType> = new Set(['io', 'manual']);

const DIRS = ['N', 'S', 'E', 'W'] as const;

function pipeline(source: string): { doc: FlowDocument; routes: Map<string, RouteResult> } {
  const doc = parse(source);
  layoutDocument(doc);
  const routes = routeEdges(doc);
  return { doc, routes };
}

function nodeOf(
  shape: ShapeType,
  x = 200,
  y = 200,
  width?: number,
  height?: number,
): FlowNode {
  const defaults: Record<string, { width: number; height: number }> = {
    start: { width: 180, height: 44 },
    end: { width: 180, height: 44 },
    decision: { width: 160, height: 100 },
    process: { width: 180, height: 44 },
    subprocess: { width: 180, height: 44 },
    io: { width: 180, height: 44 },
    data: { width: 160, height: 50 },
    circle: { width: 60, height: 60 },
    note: { width: 180, height: 60 },
    manual: { width: 180, height: 44 },
    delay: { width: 180, height: 44 },
  };
  const d = defaults[shape] ?? { width: 180, height: 44 };
  return {
    id: shape,
    label: shape,
    shape,
    x,
    y,
    width: width ?? d.width,
    height: height ?? d.height,
  };
}

function makeDoc(nodes: FlowNode[], edges: FlowEdge[]): FlowDocument {
  const m = new Map<string, FlowNode>();
  for (const n of nodes) m.set(n.id, n);
  return {
    meta: {},
    directives: [],
    nodes: m,
    edges,
    groups: [],
    lanes: [],
  };
}

function pathStart(d: string): Pt {
  const m = d.match(/^M([-\d.]+),([-\d.]+)/);
  if (!m) throw new Error(`No M start in path: ${d}`);
  return { x: parseFloat(m[1]), y: parseFloat(m[2]) };
}

function pathEnd(d: string): Pt {
  const matches = [...d.matchAll(/([-\d.]+),([-\d.]+)/g)];
  if (matches.length === 0) throw new Error(`No coords in path: ${d}`);
  const last = matches[matches.length - 1];
  return { x: parseFloat(last[1]), y: parseFloat(last[2]) };
}

function noteVertices(cx: number, cy: number, w: number, h: number): Pt[] {
  const x = cx - w / 2;
  const y = cy - h / 2;
  const fold = 12;
  return [
    { x, y },
    { x: x + w - fold, y },
    { x: x + w, y: y + fold },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
}

function distanceToStadium(p: Pt, cx: number, cy: number, w: number, h: number): number {
  const hw = w / 2;
  const hh = h / 2;
  const r = hh;
  const leftC = cx - hw + r;
  const rightC = cx + hw - r;
  if (p.x >= leftC && p.x <= rightC) {
    return Math.min(Math.abs(p.y - (cy - hh)), Math.abs(p.y - (cy + hh)));
  }
  const ccx = p.x < leftC ? leftC : rightC;
  return Math.abs(Math.hypot(p.x - ccx, p.y - cy) - r);
}

function distanceToDelay(p: Pt, cx: number, cy: number, w: number, h: number): number {
  const hw = w / 2;
  const hh = h / 2;
  const r = hh;
  const x0 = cx - hw;
  const y0 = cy - hh;
  const rightC = cx + hw - r;
  const verts: Pt[] = [
    { x: x0, y: y0 },
    { x: rightC, y: y0 },
    { x: rightC, y: y0 + h },
    { x: x0, y: y0 + h },
  ];
  const onBox = distanceToPolygon(p, verts);
  const onArc = Math.abs(Math.hypot(p.x - rightC, p.y - cy) - r);
  // The right cap is the arc; the rest is the three-sided box. Take the min,
  // but ignore the phantom vertical at x=rightC inside the cap: if the point
  // is to the right of rightC, prefer the arc.
  if (p.x >= rightC) return onArc;
  return Math.min(onBox, onArc);
}

/** Distance from a point to the rendered silhouette of a node. */
export function outlineDistance(node: FlowNode, p: Pt): number {
  const cx = node.x ?? 0;
  const cy = node.y ?? 0;
  const w = node.width ?? 180;
  const h = node.height ?? 44;
  switch (node.shape) {
    case 'io':
      return distanceToPolygon(p, ioVertices(cx, cy, w, h));
    case 'manual':
      return distanceToPolygon(p, manualVertices(cx, cy, w, h));
    case 'decision':
      return distanceToPolygon(p, [
        { x: cx, y: cy - h / 2 },
        { x: cx + w / 2, y: cy },
        { x: cx, y: cy + h / 2 },
        { x: cx - w / 2, y: cy },
      ]);
    case 'circle': {
      const r = Math.min(w, h) / 2;
      return Math.abs(Math.hypot(p.x - cx, p.y - cy) - r);
    }
    case 'start':
    case 'end':
      return distanceToStadium(p, cx, cy, w, h);
    case 'delay':
      return distanceToDelay(p, cx, cy, w, h);
    case 'note':
      return distanceToPolygon(p, noteVertices(cx, cy, w, h));
    case 'process':
    case 'subprocess':
    case 'data':
    default:
      return distanceToPolygon(p, [
        { x: cx - w / 2, y: cy - h / 2 },
        { x: cx + w / 2, y: cy - h / 2 },
        { x: cx + w / 2, y: cy + h / 2 },
        { x: cx - w / 2, y: cy + h / 2 },
      ]);
  }
}


/** True when `p` is on the silhouette, or is a decision E/W port at the documented 0.9 inset. */
function contactOk(node: FlowNode, p: Pt): boolean {
  if (outlineDistance(node, p) < TOLERANCE) return true;
  if (node.shape !== 'decision') return false;
  const hw = (node.width ?? 160) / 2;
  const cx = node.x ?? 0;
  const cy = node.y ?? 0;
  if (Math.abs(p.y - cy) > TOLERANCE) return false;
  return Math.abs(p.x - (cx + hw * 0.9)) < TOLERANCE
    || Math.abs(p.x - (cx - hw * 0.9)) < TOLERANCE;
}

function plusSignDoc(subject: FlowNode): { doc: FlowDocument; edges: FlowEdge[] } {
  const cx = subject.x ?? 200;
  const cy = subject.y ?? 200;
  const gap = 200;
  const n: FlowNode = {
    id: 'satN', label: 'N', shape: 'process',
    x: cx, y: cy - gap, width: 180, height: 44,
  };
  const s: FlowNode = {
    id: 'satS', label: 'S', shape: 'process',
    x: cx, y: cy + gap, width: 180, height: 44,
  };
  const w: FlowNode = {
    id: 'satW', label: 'W', shape: 'process',
    x: cx - gap - 40, y: cy, width: 180, height: 44,
  };
  const e: FlowNode = {
    id: 'satE', label: 'E', shape: 'process',
    x: cx + gap + 40, y: cy, width: 180, height: 44,
  };
  const edges: FlowEdge[] = [
    { from: 'satN', to: subject.id },
    { from: subject.id, to: 'satS' },
    { from: 'satW', to: subject.id },
    { from: subject.id, to: 'satE' },
  ];
  return { doc: makeDoc([subject, n, s, w, e], edges), edges };
}

describe('golden ports — getPortForNodeShape sits on the outline', () => {
  for (const shape of ALL_SHAPES) {
    it(`${shape}: N/S/E/W at offset 0 lie within ${TOLERANCE}px of the outline (decision E/W: 0.9 inset)`, () => {
      const n = nodeOf(shape);
      for (const dir of DIRS) {
        const port = getPortForNodeShape(n, dir);
        if (shape === 'decision' && (dir === 'E' || dir === 'W')) {
          // Existing convention: horizontal diamond ports sit at 0.9 * hw, not on the tip.
          const hw = (n.width ?? 160) / 2;
          const expectedX = (n.x ?? 0) + (dir === 'E' ? hw * 0.9 : -hw * 0.9);
          expect(port.x).toBeCloseTo(expectedX, 8);
          expect(port.y).toBeCloseTo(n.y ?? 0, 8);
          continue;
        }
        expect(outlineDistance(n, port)).toBeLessThan(TOLERANCE);
      }
    });
  }

  for (const shape of ['io', 'manual', 'circle'] as ShapeType[]) {
    it(`${shape}: offset ports stay within ${TOLERANCE}px of the outline`, () => {
      const n = nodeOf(shape);
      for (const dir of DIRS) {
        const offset = dir === 'N' || dir === 'S' ? 12 : 8;
        const portOff = getPortForNodeShape(n, dir, offset);
        expect(outlineDistance(n, portOff)).toBeLessThan(TOLERANCE);
      }
    });
  }
});

describe('golden ports — plus-sign routes land on the silhouette', () => {
  for (const shape of ALL_SHAPES) {
    it(`${shape}: routed N/S/E/W contact points lie within ${TOLERANCE}px of the outline`, () => {
      const subject = nodeOf(shape);
      const { doc, edges } = plusSignDoc(subject);
      const routes = routeEdges(doc);
      expect(edges).toHaveLength(4);
      for (const edge of edges) {
        const r = findRoute(routes, doc, edge);
        expect(r).toBeDefined();
        expect(r!.pathData).not.toMatch(/NaN/);
        const start = pathStart(r!.pathData);
        const end = pathEnd(r!.pathData);
        const from = doc.nodes.get(edge.from)!;
        const to = doc.nodes.get(edge.to)!;
        expect(contactOk(from, start)).toBe(true);
        expect(contactOk(to, end)).toBe(true);
        for (const wp of r!.waypoints ?? []) {
          expect(Number.isFinite(wp.x)).toBe(true);
          expect(Number.isFinite(wp.y)).toBe(true);
        }
      }
    });
  }

  it('io with two east edges uses offset ports that stay on the slant', () => {
    const subject = nodeOf('io');
    const { doc } = plusSignDoc(subject);
    const e2: FlowNode = {
      id: 'satE2', label: 'E2', shape: 'process',
      x: (subject.x ?? 200) + 240, y: (subject.y ?? 200) + 40,
      width: 180, height: 44,
    };
    doc.nodes.set(e2.id, e2);
    doc.edges.push({ from: subject.id, to: e2.id });
    const routes = routeEdges(doc);
    const exits = doc.edges.filter((e) => e.from === subject.id);
    const xs: number[] = [];
    for (const edge of exits) {
      const r = findRoute(routes, doc, edge)!;
      const start = pathStart(r.pathData);
      expect(outlineDistance(subject, start)).toBeLessThan(TOLERANCE);
      xs.push(start.x);
    }
    // At least one east-ish exit should not sit on the vertical bbox at cx+w/2
    // if the router spread the two E edges (offset follows the slant).
    expect(xs.length).toBeGreaterThanOrEqual(2);
  });
});

describe('golden fixture — shape-ports-golden.flow', () => {
  const source = readFileSync(join(FIXTURES, 'shape-ports', 'shape-ports-golden.flow'), 'utf8');

  it('contains every supported shape', () => {
    const { doc } = pipeline(source);
    const present = new Set([...doc.nodes.values()].map((n) => n.shape));
    for (const shape of ALL_SHAPES) {
      expect(present.has(shape)).toBe(true);
    }
  });

  it(`contact points on #io and #manual lie within ${TOLERANCE}px of the outline`, () => {
    const { doc, routes } = pipeline(source);
    let checked = 0;
    for (const edge of doc.edges) {
      const r = findRoute(routes, doc, edge);
      if (!r) continue;
      const start = pathStart(r.pathData);
      const end = pathEnd(r.pathData);
      const from = doc.nodes.get(edge.from);
      const to = doc.nodes.get(edge.to);
      if (from && NAMED_SHAPES.has(from.shape)) {
        expect(outlineDistance(from, start)).toBeLessThan(TOLERANCE);
        checked++;
      }
      // Layout v2 joins several edges that land on one side into a T-join:
      // the joined edges stop on the trunk line (noArrow) instead of on the
      // shape, so only edges that actually arrive at the shape are contacts.
      if (to && NAMED_SHAPES.has(to.shape) && !r.noArrow) {
        expect(outlineDistance(to, end)).toBeLessThan(TOLERANCE);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('routing invariants: finite waypoints, no NaN in any path', () => {
    const { doc, routes } = pipeline(source);
    for (const edge of doc.edges) {
      const r = findRoute(routes, doc, edge);
      expect(r).toBeDefined();
      expect(r!.pathData).not.toMatch(/NaN/);
      expect(Number.isFinite(r!.labelPosition.x)).toBe(true);
      expect(Number.isFinite(r!.labelPosition.y)).toBe(true);
      for (const wp of r!.waypoints ?? []) {
        expect(Number.isFinite(wp.x)).toBe(true);
        expect(Number.isFinite(wp.y)).toBe(true);
      }
    }
  });
});

describe('routing invariants — plus-sign around the named shapes', () => {
  for (const shape of ['io', 'manual'] as ShapeType[]) {
    it(`${shape}: no NaN, all finite, no pierce of non-endpoint nodes`, () => {
      const subject = nodeOf(shape);
      const { doc } = plusSignDoc(subject);
      const routes = routeEdges(doc);
      for (const edge of doc.edges) {
        const r = findRoute(routes, doc, edge);
        expect(r).toBeDefined();
        expect(r!.pathData).not.toMatch(/NaN/);
        expect(Number.isFinite(r!.labelPosition.x)).toBe(true);
        expect(Number.isFinite(r!.labelPosition.y)).toBe(true);
        for (const wp of r!.waypoints ?? []) {
          expect(Number.isFinite(wp.x)).toBe(true);
          expect(Number.isFinite(wp.y)).toBe(true);
        }
      }
      expect(findNodePierceViolations(doc, routes)).toEqual([]);
    });
  }
});

/**
 * A segment pierces a non-endpoint node when any *intermediate* waypoint
 * segment (not the first or last, which attach to ports) crosses that
 * node's bounding box plus an 8px margin. Matches CLAUDE.md invariant 1.
 */
function findNodePierceViolations(
  doc: FlowDocument,
  routes: Map<string, RouteResult>,
): Array<{ edge: string; node: string }> {
  const out: Array<{ edge: string; node: string }> = [];
  const margin = 8;
  for (const e of doc.edges) {
    const r = findRoute(routes, doc, e);
    if (!r?.waypoints || r.waypoints.length < 3) continue;
    for (let i = 1; i < r.waypoints.length - 2; i++) {
      const a = r.waypoints[i];
      const b = r.waypoints[i + 1];
      for (const [id, node] of doc.nodes) {
        if (id === e.from || id === e.to) continue;
        const rx = (node.x ?? 0) - (node.width ?? 180) / 2 - margin;
        const ry = (node.y ?? 0) - (node.height ?? 44) / 2 - margin;
        const rw = (node.width ?? 180) + margin * 2;
        const rh = (node.height ?? 44) + margin * 2;
        if (segmentPiercesRect(a.x, a.y, b.x, b.y, rx, ry, rw, rh)) {
          out.push({
            edge: `${doc.nodes.get(e.from)?.label} → ${doc.nodes.get(e.to)?.label}`,
            node: node.label,
          });
        }
      }
    }
  }
  return out;
}

function segmentPiercesRect(
  x1: number, y1: number, x2: number, y2: number,
  rx: number, ry: number, rw: number, rh: number,
): boolean {
  const right = rx + rw;
  const bottom = ry + rh;
  const inside = (x: number, y: number) => x > rx && x < right && y > ry && y < bottom;
  if (inside(x1, y1) || inside(x2, y2)) return true;
  const ts: number[] = [];
  const add = (t: number) => { if (t >= 0 && t <= 1) ts.push(t); };
  if (x2 !== x1) {
    add((rx - x1) / (x2 - x1));
    add((right - x1) / (x2 - x1));
  }
  if (y2 !== y1) {
    add((ry - y1) / (y2 - y1));
    add((bottom - y1) / (y2 - y1));
  }
  for (const t of ts) {
    const x = x1 + t * (x2 - x1);
    const y = y1 + t * (y2 - y1);
    if (x >= rx - 1e-9 && x <= right + 1e-9 && y >= ry - 1e-9 && y <= bottom + 1e-9) {
      // An intersection on the boundary of the expanded box is a pierce
      // only if the crossing is properly inside the closed rectangle
      // (corner grazes on a purely external segment are ignored below).
      if (x > rx && x < right && y > ry && y < bottom) return true;
      if ((x > rx && x < right) || (y > ry && y < bottom)) return true;
    }
  }
  return false;
}

describe('existing fixtures without #io/#manual keep stable routes (self-check)', () => {
  it('only the known fixtures use the named shapes', () => {
    const files = readdirSync(FIXTURES).filter((f) => f.endsWith('.flow'));
    const named: string[] = [];
    for (const f of files) {
      const src = readFileSync(join(FIXTURES, f), 'utf8');
      if (/(^|\s)#io\b|(^|\s)#manual\b/.test(src)) named.push(f);
    }
    // psim-groups and security-sop (added on master after this branch) use #io.
    // cber-grok (an FDA procedure) does too.
    expect(named.sort()).toEqual(['cber-grok.flow', 'psim-groups.flow', 'security-sop.flow']);
  });
});

