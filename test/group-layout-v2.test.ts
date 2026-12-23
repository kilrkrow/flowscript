/**
 * Issue #71: v2 layout with several #group blocks (Guy's PSIM sample).
 * Groups get their own rows, titles dodge the edges that cross their strip,
 * and branch labels stay off group borders and title strips.
 */

import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { parse } from '../src/parser/parser.js';
import { layoutDocument } from '../src/layout/dagre-layout.js';
import { routeEdges, edgeId } from '../src/layout/router.js';
import { render } from '../src/index.js';
import { resolveTheme } from '../src/themes/index.js';

const SRC = readFileSync(join(import.meta.dir, 'fixtures/psim-groups.flow'), 'utf-8');

function laidOut() {
  const doc = parse(SRC);
  doc.directives.push({ key: 'engine', value: 'v2' });
  layoutDocument(doc);
  return { doc, routes: routeEdges(doc) };
}

const box = (g: { x?: number; y?: number; width?: number; height?: number }) => ({
  x0: g.x! - g.width! / 2, x1: g.x! + g.width! / 2, y0: g.y! - g.height! / 2, y1: g.y! + g.height! / 2,
});

describe('v2 groups (issue #71)', () => {
  it('group boxes do not overlap, with room between them', () => {
    const { doc } = laidOut();
    const boxes = doc.groups.map(box).sort((a, b) => a.y0 - b.y0);
    expect(boxes.length).toBe(4);
    for (let i = 1; i < boxes.length; i++) expect(boxes[i].y0).toBeGreaterThan(boxes[i - 1].y1 + 20);
  });

  it('no edge runs through a group title', () => {
    for (const theme of ['clean', 'clean-dark']) {
      const svg = render(SRC, { engine: 'v2', theme: resolveTheme(theme) });
      const { routes } = laidOut();
      const titles = [...svg.matchAll(/<rect x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="32"[\s\S]*?<text x="([-\d.]+)" text-anchor="(\w+)"[^>]*class="fs-group-label">([^<]*)</g)];
      expect(titles.length).toBe(4);
      for (const t of titles) {
        const y0 = Number(t[2]), x = Number(t[4]), anchor = t[5], label = t[6];
        const w = label.length * (12 * 0.62 + 1);
        const x0 = anchor === 'middle' ? x - w / 2 : anchor === 'start' ? x : x - w;
        for (const [, r] of routes) {
          const pts = r.waypoints ?? [];
          for (let i = 1; i < pts.length; i++) {
            const a = pts[i - 1], b = pts[i];
            if (a.x !== b.x || Math.max(a.y, b.y) <= y0 || Math.min(a.y, b.y) >= y0 + 32) continue;
            expect(a.x < x0 - 4 || a.x > x0 + w + 4).toBe(true);
          }
        }
      }
    }
  });

  it('branch labels stay off group borders and title strips', () => {
    const { doc, routes } = laidOut();
    const frames = doc.groups.map(box);
    doc.edges.forEach((e, i) => {
      if (!e.condition) return;
      const p = routes.get(edgeId(i, e))!.labelPosition!;
      const w = e.condition.length * 7.5 + 12;
      const r = { x0: p.x - w / 2, x1: p.x + w / 2, y0: p.y - 10, y1: p.y + 10 };
      for (const f of frames) {
        const hits = r.x1 > f.x0 && r.x0 < f.x1 && r.y1 > f.y0 && r.y0 < f.y1;
        if (!hits) continue;
        const inside = r.x0 > f.x0 && r.x1 < f.x1 && r.y0 > f.y0 + 32 && r.y1 < f.y1;
        expect(`${e.condition} inside=${inside}`).toBe(`${e.condition} inside=true`);
      }
    });
  });
});
