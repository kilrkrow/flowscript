/**
 * Issue #78 cutoff: a top-to-bottom diagram without swimlanes is laid out as on
 * master first. Only when that puts Start's centre past two thirds of the width
 * spanned by all boxes is it laid out again with side branches opening right.
 * band-63: Start at 63.4% on master (inside the 50-67% band) keeps master's layout.
 * past-67: Start at 78.8% on master (the nearest sample past 67%) is re-laid out,
 * and Start ends left of centre.
 */

import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parse } from '../src/parser/parser.js';
import { layoutDocument } from '../src/layout/dagre-layout.js';
import { routeEdges, findRoute } from '../src/layout/router.js';
import { MASTER_CUTOFF } from './helpers/master-cutoff-78.js';

const DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'issue-78', 'cutoff');

function load(name: string) {
  const doc = parse(readFileSync(join(DIR, `${name}.flow`), 'utf8'));
  doc.directives.push({ key: 'engine', value: 'v2' });
  layoutDocument(doc);
  const routes = routeEdges(doc);
  const r2 = (p: { x: number; y: number }) => [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100];
  const nodes = [...doc.nodes.values()];
  const s = nodes.find(n => n.shape === 'start') ?? nodes[0];
  const x0 = Math.min(...nodes.map(n => n.x! - n.width! / 2));
  const x1 = Math.max(...nodes.map(n => n.x! + n.width! / 2));
  return {
    lanes: doc.lanes.length,
    share: (s.x! - x0) / (x1 - x0),
    snap: {
      nodes: nodes.map(n => [n.id, +n.x!.toFixed(2), +n.y!.toFixed(2)]),
      edges: doc.edges.map(e => {
        const r = findRoute(routes, doc, e);
        return [`${e.from}->${e.to}:${e.condition ?? ''}`, (r?.waypoints ?? []).map(r2), r?.labelPosition ? r2(r.labelPosition) : null];
      }),
    },
  };
}

describe('#78 cutoff at two thirds of the width', () => {
  it('band-63: Start between 50% and 67% on master keeps master positions, routes and labels', () => {
    const m = MASTER_CUTOFF['band-63'];
    expect(m.masterStartShare).toBeGreaterThan(0.5);
    expect(m.masterStartShare).toBeLessThanOrEqual(2 / 3);
    const got = load('band-63');
    expect(got.lanes).toBe(0);
    expect(got.snap).toEqual({ nodes: m.nodes, edges: m.edges });
    expect(got.share).toBeCloseTo(m.masterStartShare, 3);
  });

  it('past-67: Start past 67% on master is re-laid out with Start left of centre', () => {
    const m = MASTER_CUTOFF['past-67'];
    expect(m.masterStartShare).toBeGreaterThan(2 / 3);
    const got = load('past-67');
    expect(got.lanes).toBe(0);
    expect(got.snap).not.toEqual({ nodes: m.nodes, edges: m.edges });
    expect(got.share).toBeLessThanOrEqual(0.5);
  });
});
