/**
 * Issue #78: in top-to-bottom diagrams, Start sits at the top left, the main
 * path runs down the left side and side branches open to the right.
 * LR, RL and BT placement, and TB swimlanes, stay exactly as on master.
 */

import { describe, it, expect } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parse } from '../src/parser/parser.js';
import { layoutDocument } from '../src/layout/dagre-layout.js';
import { routeEdges, findRoute } from '../src/layout/router.js';
import { getDirection } from '../src/parser/ast.js';
import type { FlowDocument, FlowNode } from '../src/parser/ast.js';
import type { RouteResult } from '../src/layout/router.js';
import { MASTER_POSITIONS } from './helpers/master-positions-78.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(__dirname, 'fixtures');
type Pt = { x: number; y: number };

function setDir(src: string, d: string): string {
  return /^@direction\s+\w+/m.test(src) ? src.replace(/^@direction\s+\w+/m, '@direction ' + d) : '@direction ' + d + '\n' + src;
}

function load(src: string): { doc: FlowDocument; routes: Map<string, RouteResult> } {
  const doc = parse(src);
  doc.directives.push({ key: 'engine', value: 'v2' });
  layoutDocument(doc);
  return { doc, routes: routeEdges(doc) };
}

const fixtures = readdirSync(FIXTURES).filter(f => f.endsWith('.flow')).map(f => f.replace(/\.flow$/, '')).sort();
const src = (f: string) => readFileSync(join(FIXTURES, `${f}.flow`), 'utf8');

function startNode(doc: FlowDocument): FlowNode {
  const nodes = [...doc.nodes.values()];
  return nodes.find(n => n.shape === 'start') ?? nodes.find(n => n.shape !== 'note') ?? nodes[0];
}

const SUPPORT = (() => {
  const ed = readFileSync(join(__dirname, '..', 'editor', 'index.html'), 'utf8');
  return ed.match(/support: `([\s\S]*?)`,/)![1];
})();

describe('#78 TB: Start at the top left, side branches to the right', () => {
  for (const f of fixtures) {
    const declared = getDirection(parse(src(f)));
    if (declared !== 'TB') continue;
    it(`${f}: no box is centered left of Start, and boxes outside its column lie right of its center line`, () => {
      const { doc } = load(src(f));
      if (doc.lanes.length > 0) return; // swimlanes keep their lane order
      const s = startNode(doc);
      const bad: string[] = [];
      for (const n of doc.nodes.values()) {
        if (n === s) continue;
        if (n.x! < s.x! - 1) bad.push(`${n.label}: centered left of Start`);
        else if (Math.abs(n.x! - s.x!) > 1 && n.x! - n.width! / 2 < s.x! - 0.5)
          bad.push(`${n.label}: outside Start's column but crosses its center line`);
      }
      expect(bad).toEqual([]);
    });
  }
});

describe('#78 LR: Start is in the leftmost column', () => {
  for (const f of fixtures) {
    it(f, () => {
      const { doc } = load(setDir(src(f), 'LR'));
      if (doc.lanes.length > 0) return;
      const s = startNode(doc);
      const left = [...doc.nodes.values()].filter(n => n !== s && n.x! < s.x! - 1).map(n => n.label);
      expect(left).toEqual([]);
    });
  }
});

describe('#78 LR, RL, BT and TB swimlanes keep master positions', () => {
  for (const f of fixtures) {
    for (const d of ['LR', 'RL', 'BT', 'TB'] as const) {
      const key = `${f}|${d}`;
      if (!MASTER_POSITIONS[key]) continue;
      it(key, () => {
        const { doc } = load(d === 'TB' ? src(f) : setDir(src(f), d));
        if (d === 'TB' && doc.lanes.length === 0) return;
        const got = [...doc.nodes.values()].map(n => [n.id, +n.x!.toFixed(2), +n.y!.toFixed(2)]);
        expect(got).toEqual(MASTER_POSITIONS[key]);
      });
    }
  }
});

// ── three or more branches: the shared right-hand line (A4 exception) ──

interface LabelBox { text: string; x0: number; x1: number; y0: number; y1: number; cx: number; cy: number }

function labelBoxes(doc: FlowDocument, routes: Map<string, RouteResult>): Map<FlowDocument['edges'][number], LabelBox> {
  const m = new Map<FlowDocument['edges'][number], LabelBox>();
  for (const e of doc.edges) {
    const text = e.label ?? e.condition;
    const r = findRoute(routes, doc, e);
    if (!text || !r) continue;
    const w = text.length * 7.5 + 12, { x, y } = r.labelPosition;
    m.set(e, { text, cx: x, cy: y, x0: x - w / 2, x1: x + w / 2, y0: y - 10, y1: y + 10 });
  }
  return m;
}

const onSeg = (p: Pt, a: Pt, b: Pt) =>
  a.x === b.x ? Math.abs(p.x - a.x) < 0.5 && p.y >= Math.min(a.y, b.y) - 0.5 && p.y <= Math.max(a.y, b.y) + 0.5
    : Math.abs(p.y - a.y) < 0.5 && p.x >= Math.min(a.x, b.x) - 0.5 && p.x <= Math.max(a.x, b.x) + 0.5;
const onPath = (p: Pt, pts: Pt[]) => pts.some((q, i) => i > 0 && onSeg(p, pts[i - 1], q));

function distToPath(box: LabelBox, pts: Pt[]): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const dx = Math.max(Math.min(a.x, b.x) - box.cx, 0, box.cx - Math.max(a.x, b.x));
    const dy = Math.max(Math.min(a.y, b.y) - box.cy, 0, box.cy - Math.max(a.y, b.y));
    best = Math.min(best, Math.hypot(dx, dy));
  }
  return best;
}

function branchLabelChecks(name: string, source: string) {
  it(`${name}: every branch label is readable, touches no other label, and sits beside its own line`, () => {
    const { doc, routes } = load(source);
    const labels = labelBoxes(doc, routes);
    const problems: string[] = [];
    const all = [...labels.entries()];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i][1], b = all[j][1];
      if (a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1) problems.push(`labels "${a.text}" and "${b.text}" overlap`);
    }
    for (const [e, lb] of all) {
      const own = findRoute(routes, doc, e)!.waypoints!;
      // Readable: the label's background must not cover another edge's line.
      for (const o of doc.edges) {
        if (o === e) continue;
        const p = findRoute(routes, doc, o)?.waypoints;
        if (!p) continue;
        const covered = p.some((q, k) => {
          if (k === 0) return false;
          const a = p[k - 1];
          const lo = { x: Math.min(a.x, q.x), x2: Math.max(a.x, q.x), y: Math.min(a.y, q.y), y2: Math.max(a.y, q.y) };
          return lo.x2 > lb.x0 && lo.x < lb.x1 && lo.y2 > lb.y0 && lo.y < lb.y1;
        });
        if (covered) problems.push(`label "${lb.text}" covers the line ${o.from} -> ${o.to}`);
      }
      // Beside its own line: close to it, and not sitting on it.
      const dOwn = distToPath(lb, own);
      if (dOwn > 40) problems.push(`label "${lb.text}" is ${dOwn.toFixed(0)}px from its own line`);
      if (onPath({ x: lb.cx, y: lb.cy }, own)) problems.push(`label "${lb.text}" sits on its own line`);
      // Beside its own drop when branches share the line out of the tip:
      // the label center is level with a vertical segment of its own edge.
      const src = doc.nodes.get(e.from)!;
      if (src.shape === 'decision') {
        const shared = doc.edges.some(o => o !== e && o.from === e.from && findRoute(routes, doc, o) &&
          onPath(own[0], findRoute(routes, doc, o)!.waypoints!) &&
          Math.abs(findRoute(routes, doc, o)!.waypoints![0].x - own[0].x) < 1 && Math.abs(findRoute(routes, doc, o)!.waypoints![0].y - own[0].y) < 1);
        if (shared) {
          const besideDrop = own.some((q, k) => k > 0 && own[k - 1].x === q.x && lb.cy >= Math.min(own[k - 1].y, q.y) - 1 && lb.cy <= Math.max(own[k - 1].y, q.y) + 1 && Math.abs(lb.cx - q.x) < lb.x1 - lb.x0);
          if (!besideDrop) problems.push(`label "${lb.text}" is not beside its own drop`);
        }
      }
    }
    expect(problems).toEqual([]);
  });
}

describe('#78 three or more branches open to the right on one shared line', () => {
  branchLabelChecks('multi-branch-decision', src('multi-branch-decision'));
  branchLabelChecks("editor's support example", SUPPORT);

  it('multi-branch-decision: the first branch goes down, the others leave the right tip and drop to their own boxes', () => {
    const { doc, routes } = load(src('multi-branch-decision'));
    const d = [...doc.nodes.values()].find(n => n.shape === 'decision')!;
    const outs = doc.edges.filter(e => e.from === d.id);
    const first = findRoute(routes, doc, outs[0])!.waypoints!;
    expect(first[0].y).toBeGreaterThan(d.y!); // leaves the bottom tip
    for (const e of outs.slice(1)) {
      const p = findRoute(routes, doc, e)!.waypoints!;
      expect(p[0].x).toBeGreaterThan(d.x!); // leaves the right tip
      const t = doc.nodes.get(e.to)!;
      expect(t.x!).toBeGreaterThan(d.x!);
    }
    // No two branch lines run on top of each other beyond the shared stretch.
  });
});
