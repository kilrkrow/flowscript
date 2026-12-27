/**
 * Line jumps: every true crossing gets exactly one bump, also close to a
 * corner, an arrowhead or another crossing. Lines that only touch or merge
 * get none.
 */

import { describe, it, expect } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import type { FlowDocument } from '../src/parser/ast.js';
import { parse } from '../src/parser/parser.js';
import { layoutDocument } from '../src/layout/dagre-layout.js';
import { applyLineJumps, edgeId, routeEdges, waypointsToRoundedPath, type RouteResult } from '../src/layout/router.js';

type Pt = [number, number];
interface Bump { x: number; y: number; r: number; horizontal: boolean; rises: boolean }

/** Run the jump pass over hand-drawn lines and return their path data. */
function draw(...lines: Array<Pt[] | { pts: Pt[]; noArrow?: boolean; yieldOnCross?: boolean }>): string[] {
  const edges = lines.map((_, i) => ({ from: `a${i}`, to: `b${i}` }));
  const routes = new Map<string, RouteResult>();
  lines.forEach((line, i) => {
    const { pts, ...rest } = Array.isArray(line) ? { pts: line } : line;
    const waypoints = pts.map(([x, y]) => ({ x, y }));
    routes.set(edgeId(i, edges[i]), {
      ...rest, waypoints, pathData: waypointsToRoundedPath(waypoints, 8), labelPosition: { x: 0, y: 0 },
    });
  });
  applyLineJumps({ edges } as unknown as FlowDocument, routes, 8);
  return edges.map((e, i) => routes.get(edgeId(i, e))!.pathData);
}

const NUM = '(-?[\\d.]+(?:e-?\\d+)?)';
function bumps(path: string): Bump[] {
  const re = new RegExp(`L${NUM},${NUM} A${NUM},\\S+ 0 0 ([01]) ${NUM},${NUM}`, 'g');
  return [...path.matchAll(re)].map(m => {
    const [x0, y0, r, sweep, x1, y1] = m.slice(1).map(Number);
    const horizontal = Math.abs(y1 - y0) < 0.01;
    const forward = horizontal ? x1 > x0 : y1 > y0;
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, r, horizontal, rises: forward === (sweep === 1) };
  });
}

/** Length of the path through all its points; doubling back makes it longer. */
function drawnLength(path: string): number {
  const pts = [...path.matchAll(new RegExp(`(?:^M|[LQ ])${NUM},${NUM}(?= [LAQ-\\d]|$)`, 'g'))]
    .map(m => [Number(m[1]), Number(m[2])]);
  return pts.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
}

describe('line jumps on hand-drawn lines', () => {
  const across: Pt[] = [[0, 100], [400, 100]];

  it('bumps a long line 13px before its corner', () => {
    // The old cutoff was 5% of the line's length: 17px on this 338px run.
    const [a, b] = draw([[325, 0], [325, 300]], [[0, 100], [338, 100], [338, 300]]);
    expect(bumps(a)).toEqual([]);
    expect(bumps(b)).toMatchObject([{ x: 325, y: 100, r: 4 }]);
    expect(b).toContain('L330,100 Q338,100 338,108'); // corner keeps its full radius
  });

  it('puts the bump on the other line when a corner is in the way', () => {
    const [a, b] = draw([[330, 0], [330, 300]], [[0, 100], [338, 100], [338, 300]]);
    expect(bumps(a)).toMatchObject([{ x: 330, y: 100, r: 4 }]);
    expect(bumps(b)).toEqual([]);
  });

  it('puts the bump on the other line when the arrowhead is in the way', () => {
    const [a, b] = draw([[390, 0], [390, 300]], across);
    expect(bumps(a)).toHaveLength(1);
    expect(bumps(b)).toEqual([]);
  });

  it('shrinks the bump and the corner when neither line has room', () => {
    const paths = draw([[0, 300], [0, 94], [-300, 94]], [[-200, 100], [6, 100], [6, 300]]);
    const all = paths.flatMap(bumps);
    expect(all).toHaveLength(1);
    expect(all[0].r).toBe(3);
  });

  it('two close lines: the bumps do not overlap', () => {
    const paths = draw([[200, 0], [200, 300]], [[206, 0], [206, 300]], across);
    expect(paths.map(p => bumps(p).length)).toEqual([0, 1, 1]);
  });

  it('a line crossing a shared trunk gets one bump', () => {
    const [, , c] = draw([[200, 0], [200, 300]], [[200, 0], [200, 250], [300, 250]], across);
    expect(bumps(c)).toHaveLength(1);
  });

  it('lines sharing a trunk bump to the same side, also in opposite directions', () => {
    const [a, b, c] = draw(across, [[200, 0], [200, 300]], [[200, 300], [200, 0]]);
    expect(bumps(a)).toEqual([]);
    expect(bumps(b)).toHaveLength(1);
    expect(bumps(c)).toEqual(bumps(b));
  });

  it('lines that share a port or merge get no bump', () => {
    const paths = draw(
      across,
      { pts: [[200, 0], [200, 100]], noArrow: true },  // merges into the line
      [[0, 100], [0, 300]],                            // starts at the same port
      [[300, 100], [300, 300]],                        // branches off the line
    );
    expect(paths.flatMap(bumps)).toEqual([]);
  });
});

/** Crossings by more than half a pixel, from the waypoints alone. */
function crossings(lines: RouteResult[]): Array<{ x: number; y: number; lines: [number, number] }> {
  const out: Array<{ x: number; y: number; lines: [number, number] }> = [];
  const inside = (v: number, a: number, b: number) => v > Math.min(a, b) + 0.5 && v < Math.max(a, b) - 0.5;
  lines.forEach((h, i) => lines.forEach((v, j) => {
    if (i === j) return;
    for (let k = 1; k < h.waypoints!.length; k++) for (let m = 1; m < v.waypoints!.length; m++) {
      const [a, b, c, d] = [h.waypoints![k - 1], h.waypoints![k], v.waypoints![m - 1], v.waypoints![m]];
      if (a.y !== b.y || c.x !== d.x) continue;
      if (inside(c.x, a.x, b.x) && inside(a.y, c.y, d.y)) out.push({ x: c.x, y: a.y, lines: [i, j] });
    }
  }));
  return out;
}

/** What is wrong with the bumps of a diagram; also counts its crossings. */
function check(source: string, directives: Record<string, string>): { crossings: number; problems: string[] } {
  const doc = parse(source);
  for (const [key, value] of Object.entries(directives)) doc.directives.push({ key, value });
  layoutDocument(doc);
  const lines = [...routeEdges(doc).values()].filter(r => r.waypoints && r.waypoints.length > 1);
  const all = lines.map(l => bumps(l.pathData));
  const found = crossings(lines);
  const problems: string[] = [];
  for (const c of found) {
    const here = c.lines.flatMap(i => all[i].filter(b => Math.abs(b.x - c.x) <= 1 && Math.abs(b.y - c.y) <= 1));
    if (here.length !== 1) problems.push(`${here.length} bumps at ${c.x},${c.y}`);
  }
  lines.forEach((l, i) => {
    const w = l.waypoints!;
    const length = w.slice(1).reduce((sum, p, k) => sum + Math.hypot(p.x - w[k].x, p.y - w[k].y), 0);
    if (drawnLength(l.pathData) > length + 0.1) problems.push(`line ${i} doubles back`);
  });
  return { crossings: found.length, problems };
}

describe('line jumps in whole diagrams', () => {
  const dir = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
  for (const file of readdirSync(dir).filter(f => f.endsWith('.flow'))) {
    for (const engine of ['v2', 'classic']) {
      it(`${file} (${engine})`, () => {
        expect(check(readFileSync(join(dir, file), 'utf8'), { engine }).problems).toEqual([]);
      });
    }
  }

  for (const engine of ['v2', 'classic']) {
    for (const direction of ['TB', 'LR', 'BT', 'RL']) {
      it(`random diagrams (${engine}, ${direction})`, () => {
        let seed = 1;
        const pick = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
        let total = 0;
        for (let k = 0; k < 12; k++) {
          const n = 6 + pick(5);
          const shapes = ['', '', '#decision ', '#io ', '#manual '];
          let src = '';
          for (let i = 0; i < n; i++) src += `${shapes[pick(shapes.length)]}Step ${i} @n${i}\n`;
          for (let i = 0; i < n; i++) {
            const from = pick(n);
            src += `@n${from} ${pick(5) ? '->' : '~>'} @n${(from + 1 + pick(n - 1)) % n}\n`;
          }
          const result = check(src, { engine, direction });
          expect({ src, problems: result.problems }).toEqual({ src, problems: [] });
          total += result.crossings;
        }
        expect(total).toBeGreaterThan(10);
      });
    }
  }
});
