/**
 * Issue #33: skip-edge channel spread must not reuse a slot when two
 * skip edges share a channel and their vertical ranges overlap.
 *
 * The reported incident-response pair no longer collides on master, so
 * this file uses a denser fixture (six upward skips in the same outer
 * channel) that still fails under `edgeIndex % 4`.
 */

import { describe, it, expect } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse } from '../src/parser/parser.js';
import { layoutDocument, getGridMeta } from '../src/layout/dagre-layout.js';
import { routeEdges, findRoute, edgeId } from '../src/layout/router.js';
import { getPortForNodeShape } from '../src/layout/shape-ports.js';
import type { FlowDocument, FlowNode, FlowEdge } from '../src/parser/ast.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SPREAD = 14;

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
