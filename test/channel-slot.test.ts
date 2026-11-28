/**
 * Issue #33: skip-edge channel spread must not reuse a slot when two
 * skip edges share a channel and their vertical ranges overlap.
 *
 * The reported incident-response pair no longer collides on master, so
 * this file uses a denser fixture (six or more skip edges in the same
 * outer channel whose vertical ranges overlap) that still fails under
 * `edgeIndex % 4`.
 */

import { describe, it, expect } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse } from '../src/parser/parser.js';
import { layoutDocument, getGridMeta } from '../src/layout/dagre-layout.js';
import { routeEdges, findRoute, edgeId, inspectSkipChannels, SKIP_CHANNEL_SPREAD } from '../src/layout/router.js';
import { getPortForNodeShape } from '../src/layout/shape-ports.js';
import type { FlowDocument, FlowNode, FlowEdge } from '../src/parser/ast.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SPREAD = SKIP_CHANNEL_SPREAD;

function loadFixture(name: string): string {
  const file = name.endsWith('.flow') ? name : `${name}.flow`;
  return readFileSync(join(__dirname, 'fixtures', file), 'utf8');
}

function pipeline(source: string) {
  const doc = parse(source);
  layoutDocument(doc);
  const routes = routeEdges(doc);
  return { doc, routes, meta: getGridMeta(doc) };
}

/** X of the longest vertical trunk in a skip route — the channel x. */
function skipChannelX(waypoints: Array<{ x: number; y: number }>): number | undefined {
  let best: { x: number; len: number } | undefined;
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    if (Math.abs(a.x - b.x) < 0.01) {
      const len = Math.abs(a.y - b.y);
      if (!best || len > best.len) best = { x: a.x, len };
    }
  }
  return best?.x;
}

interface SkipInfo {
  i: number;
  edge: FlowEdge;
  from: string;
  to: string;
  minRow: number;
  maxRow: number;
  channelX: number;
}

function skipEdgesOf(
  doc: FlowDocument,
  routes: ReturnType<typeof routeEdges>,
  meta: NonNullable<ReturnType<typeof getGridMeta>>,
): SkipInfo[] {
  const out: SkipInfo[] = [];
  for (let i = 0; i < doc.edges.length; i++) {
    const edge = doc.edges[i];
    const ek = edgeId(i, edge);
    if (!meta.skipEdges.has(ek)) continue;
    const r = findRoute(routes, doc, edge);
    const cx = r?.waypoints ? skipChannelX(r.waypoints) : undefined;
    if (cx === undefined) continue;
    const fromRow = meta.nodeRow.get(edge.from) ?? 0;
    const toRow = meta.nodeRow.get(edge.to) ?? 0;
    out.push({
      i,
      edge,
      from: doc.nodes.get(edge.from)?.label ?? edge.from,
      to: doc.nodes.get(edge.to)?.label ?? edge.to,
      minRow: Math.min(fromRow, toRow),
      maxRow: Math.max(fromRow, toRow),
      channelX: cx,
    });
  }
  return out;
}

function sameChannel(a: SkipInfo, b: SkipInfo, eps = 0.5): boolean {
  // Two edges share a channel when their trunks are at the same x, or
  // a multiple of SPREAD apart (already-spread siblings in one trench).
  const delta = Math.abs(a.channelX - b.channelX);
  const steps = delta / SPREAD;
  return Math.abs(steps - Math.round(steps)) < 0.05 || delta < eps;
}

function rangesOverlap(a: SkipInfo, b: SkipInfo): boolean {
  return a.minRow <= b.maxRow && b.minRow <= a.maxRow;
}

function overlappingSameChannelPairs(skips: SkipInfo[]): Array<[SkipInfo, SkipInfo]> {
  const pairs: Array<[SkipInfo, SkipInfo]> = [];
  for (let i = 0; i < skips.length; i++) {
    for (let j = i + 1; j < skips.length; j++) {
      if (rangesOverlap(skips[i], skips[j]) && sameChannel(skips[i], skips[j])) {
        pairs.push([skips[i], skips[j]]);
      }
    }
  }
  return pairs;
}

function sharedSlotPairs(skips: SkipInfo[]): Array<[SkipInfo, SkipInfo]> {
  return overlappingSameChannelPairs(skips).filter(
    ([a, b]) => Math.abs(a.channelX - b.channelX) < 0.5,
  );
}

describe('dense outer-channel fixture (issue #33)', () => {
  it('has at least six skip edges in one outer channel with overlapping ranges', () => {
    const { doc, routes, meta } = pipeline(loadFixture('dense-outer-channel'));
    expect(meta).toBeDefined();
    const skips = skipEdgesOf(doc, routes, meta!);
    expect(skips.length).toBeGreaterThanOrEqual(6);

    // Largest clique of overlapping same-channel skips should be >= 6.
    let best = 0;
    for (const a of skips) {
      const clique = skips.filter(b =>
        sameChannel(a, b) && (a === b || rangesOverlap(a, b)),
      );
      if (clique.length > best) best = clique.length;
    }
    expect(best).toBeGreaterThanOrEqual(6);
  });

  it('overlapping skip edges in the same channel get distinct channelX values', () => {
    const { doc, routes, meta } = pipeline(loadFixture('dense-outer-channel'));
    const skips = skipEdgesOf(doc, routes, meta!);
    const shared = sharedSlotPairs(skips).map(
      ([a, b]) => `${a.from} -> ${a.to} and ${b.from} -> ${b.to} share x=${a.channelX}`,
    );
    expect(shared).toEqual([]);
    for (const [a, b] of overlappingSameChannelPairs(skips)) {
      expect(Math.abs(a.channelX - b.channelX)).toBeGreaterThanOrEqual(SPREAD);
    }
  });
});

describe('non-overlapping skip edges may reuse a slot', () => {
  it('retry-edges: two non-overlapping no-skips keep the same channelX', () => {
    // On master these already share x=190 because their vertical ranges
    // do not overlap (rows 1-2 and 4-5). The slot assigner must keep
    // that reuse so the fixture does not drift.
    const { doc, routes, meta } = pipeline(loadFixture('retry-edges'));
    const skips = skipEdgesOf(doc, routes, meta!);
    // The two skip edges: Valid? -> Validate Input and Delivered? -> Send Receipt
    expect(skips.length).toBe(2);
    expect(rangesOverlap(skips[0], skips[1])).toBe(false);
    expect(Math.abs(skips[0].channelX - skips[1].channelX)).toBeLessThan(0.5);
  });
});

describe('prediction path and router agree on channelX', () => {
  it('for every fixture skip edge, routed skipChannelX matches the slot-adjusted re-derive', () => {
    const files = readdirSync(join(__dirname, 'fixtures')).filter(f => f.endsWith('.flow'));
    expect(files.length).toBeGreaterThan(0);
    const mismatches: string[] = [];
    for (const f of files) {
      const { doc } = pipeline(loadFixture(f));
      for (const s of inspectSkipChannels(doc)) {
        if (s.routedChannelX === undefined) {
          mismatches.push(`${f}: ${s.from} -> ${s.to} missing routed skipChannelX`);
          continue;
        }
        if (Math.abs(s.expectedChannelX - s.routedChannelX) >= 0.5) {
          mismatches.push(
            `${f}: ${s.from} -> ${s.to} expected ${s.expectedChannelX} routed ${s.routedChannelX} slot ${s.slot}`,
          );
        }
      }
    }
    expect(mismatches).toEqual([]);
  });
});

describe('routeGridSkip no longer uses edgeIndex % 4', () => {
  it('the spread rule in routeGridSkip has no % 4 leftover', () => {
    const src = readFileSync(join(__dirname, '../src/layout/router.ts'), 'utf8');
    const start = src.indexOf('function routeGridSkip(');
    const end = src.indexOf('// ── Grid port reservation');
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const body = src.slice(start, end);
    expect(body.includes('edgeIndex % 4')).toBe(false);
    expect(body.includes('% 4')).toBe(false);
    expect(body.includes('applySkipSpread')).toBe(true);
  });
});

describe('learning-flow shared-slot pair is separated', () => {
  it('Re-watch Demo Video and Attend Tutoring Session no longer share a channelX', () => {
    const { doc, routes, meta } = pipeline(loadFixture('learning-flow'));
    const skips = skipEdgesOf(doc, routes, meta!);
    const a = skips.find(s => s.from === 'Re-watch Demo Video' && s.to === 'Watch Demo Video');
    const b = skips.find(s => s.from === 'Attend Tutoring Session' && s.to === 'Take Practice Quiz');
    expect(a).toBeDefined();
    expect(b).toBeDefined();
    expect(rangesOverlap(a!, b!)).toBe(true);
    expect(Math.abs(a!.channelX - b!.channelX)).toBeGreaterThanOrEqual(SPREAD);
  });
});

function segmentPiercesRect(
  x1: number, y1: number, x2: number, y2: number,
  rx: number, ry: number, rw: number, rh: number,
): boolean {
  const left = rx, right = rx + rw, top = ry, bottom = ry + rh;
  if (Math.max(x1, x2) <= left) return false;
  if (Math.min(x1, x2) >= right) return false;
  if (Math.max(y1, y2) <= top) return false;
  if (Math.min(y1, y2) >= bottom) return false;
  if (x1 > left && x1 < right && y1 > top && y1 < bottom) return true;
  if (x2 > left && x2 < right && y2 > top && y2 < bottom) return true;
  if (x1 === x2) {
    if (x1 <= left || x1 >= right) return false;
    const ymin = Math.min(y1, y2), ymax = Math.max(y1, y2);
    return ymax > top && ymin < bottom;
  }
  if (y1 === y2) {
    if (y1 <= top || y1 >= bottom) return false;
    const xmin = Math.min(x1, x2), xmax = Math.max(x1, x2);
    return xmax > left && xmin < right;
  }
  return false;
}

function nearestFace(node: FlowNode, pt: { x: number; y: number }): 'N' | 'S' | 'E' | 'W' {
  const dirs = ['N', 'S', 'E', 'W'] as const;
  let best: 'N' | 'S' | 'E' | 'W' = 'N';
  let bestD = Infinity;
  for (const d of dirs) {
    const p = getPortForNodeShape(node, d);
    const dist = Math.hypot(p.x - pt.x, p.y - pt.y);
    if (dist < bestD) {
      bestD = dist;
      best = d;
    }
  }
  return best;
}

describe('routing invariants hold on every fixture, including the dense one', () => {
  const files = readdirSync(join(__dirname, 'fixtures')).filter(f => f.endsWith('.flow'));

  it('no mid-path pierce, all waypoints finite, no new port stacking of non-self-loop edges', () => {
    const issues: string[] = [];
    for (const f of files) {
      const { doc, routes } = pipeline(loadFixture(f));
      const portMap = new Map<string, Array<{ x: number; y: number; edge: string; self: boolean }>>();
      for (const e of doc.edges) {
        const r = findRoute(routes, doc, e);
        const wp = r?.waypoints ?? [];
        for (const p of wp) {
          if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
            issues.push(`${f}: non-finite waypoint on ${e.from} -> ${e.to}`);
          }
        }
        // Invariant 1: no pierce. 8px margin, terminal segments exempt.
        for (let i = 0; i < wp.length - 1; i++) {
          if (i === 0 || i === wp.length - 2) continue;
          const a = wp[i], b = wp[i + 1];
          for (const [id, node] of doc.nodes) {
            if (id === e.from || id === e.to) continue;
            const m = 8;
            const rx = (node.x ?? 0) - (node.width ?? 180) / 2 - m;
            const ry = (node.y ?? 0) - (node.height ?? 44) / 2 - m;
            const rw = (node.width ?? 180) + 2 * m;
            const rh = (node.height ?? 44) + 2 * m;
            if (segmentPiercesRect(a.x, a.y, b.x, b.y, rx, ry, rw, rh)) {
              issues.push(`${f}: ${doc.nodes.get(e.from)?.label} -> ${doc.nodes.get(e.to)?.label} pierces ${node.label}`);
            }
          }
        }
        if (wp.length >= 2) {
          const from = doc.nodes.get(e.from);
          const to = doc.nodes.get(e.to);
          const self = e.from === e.to;
          if (from) {
            const face = nearestFace(from, wp[0]);
            const k = `${e.from}:${face}:exit`;
            const arr = portMap.get(k) ?? [];
            arr.push({ x: wp[0].x, y: wp[0].y, edge: `${from.label} -> ${to?.label}`, self });
            portMap.set(k, arr);
          }
          if (to) {
            const face = nearestFace(to, wp[wp.length - 1]);
            const k = `${e.to}:${face}:entry`;
            const arr = portMap.get(k) ?? [];
            arr.push({ x: wp[wp.length - 1].x, y: wp[wp.length - 1].y, edge: `${from?.label} -> ${to.label}`, self });
            portMap.set(k, arr);
          }
        }
      }
      for (const [k, pts] of portMap) {
        for (let i = 0; i < pts.length; i++) {
          for (let j = i + 1; j < pts.length; j++) {
            if (pts[i].self || pts[j].self) continue;
            const d = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
            if (d < 4) {
              issues.push(`${f}: stacked ports ${k} ${pts[i].edge} & ${pts[j].edge} d=${d.toFixed(2)}`);
            }
          }
        }
      }
    }
    expect(issues).toEqual([]);
  });
});
