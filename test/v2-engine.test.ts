/**
 * Layout engine v2 (docs/layout-spec.md): every fixture must meet the
 * geometric aesthetic rules, and kilrkrow's Workplace Security SOP must come out
 * the way he described it.
 */

import { describe, it, expect } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parse } from '../src/parser/parser.js';
import { layoutDocument } from '../src/layout/dagre-layout.js';
import { routeEdges, findRoute } from '../src/layout/router.js';
import { getPortForNodeShape } from '../src/layout/shape-ports.js';
import type { FlowDocument, FlowEdge, FlowNode } from '../src/parser/ast.js';
import type { RouteResult } from '../src/layout/router.js';
import { routeViolations, edgeName, routedEdges } from './helpers/route-invariants.js';
import { sharedRightBranch, namesPair } from './helpers/shared-right-branch.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(__dirname, 'fixtures');
type Pt = { x: number; y: number };
type Side = 'N' | 'S' | 'E' | 'W';

function load(name: string): { doc: FlowDocument; routes: Map<string, RouteResult> } {
  const doc = parse(readFileSync(join(FIXTURES, `${name}.flow`), 'utf8'));
  doc.directives.push({ key: 'engine', value: 'v2' });
  layoutDocument(doc);
  return { doc, routes: routeEdges(doc) };
}

function sideAt(n: FlowNode, p: Pt): Side | null {
  for (const s of ['N', 'S', 'E', 'W'] as Side[]) {
    const q = getPortForNodeShape(n, s);
    if (Math.abs(q.x - p.x) <= 1 && Math.abs(q.y - p.y) <= 1) return s;
  }
  return null;
}

function onSeg(p: Pt, a: Pt, b: Pt): boolean {
  if (a.x === b.x) return Math.abs(p.x - a.x) < 0.5 && p.y >= Math.min(a.y, b.y) - 0.5 && p.y <= Math.max(a.y, b.y) + 0.5;
  return Math.abs(p.y - a.y) < 0.5 && p.x >= Math.min(a.x, b.x) - 0.5 && p.x <= Math.max(a.x, b.x) + 0.5;
}

function pts(doc: FlowDocument, routes: Map<string, RouteResult>, e: FlowEdge): Pt[] {
  return findRoute(routes, doc, e)!.waypoints!;
}

/** Aesthetic-rule violations of a v2 layout, as readable strings. */
function aestheticViolations(doc: FlowDocument, routes: Map<string, RouteResult>): string[] {
  const out: string[] = [];
  const name = (e: FlowEdge) => `${doc.nodes.get(e.from)!.label} → ${doc.nodes.get(e.to)!.label}`;
  for (const e of doc.edges) {
    if (e.from === e.to) continue;
    const p = pts(doc, routes, e);
    const from = doc.nodes.get(e.from)!, to = doc.nodes.get(e.to)!;
    // A1 / A2: ports are side centers (diamond tips), never a diamond's N exit.
    const s = sideAt(from, p[0]), t = sideAt(to, p[p.length - 1]);
    if (!s) out.push(`${name(e)}: does not leave from a side center`);
    if (findRoute(routes, doc, e)!.noArrow) {
      // A6 merge: it must end on the line of another edge into the same node.
      const end = p[p.length - 1];
      const onOther = doc.edges.some(o => o !== e && o.to === e.to && !findRoute(routes, doc, o)!.noArrow &&
        pts(doc, routes, o).some((q, i, arr) => i > 0 && onSeg(end, arr[i - 1], q)));
      if (!onOther) out.push(`${name(e)}: merge does not meet another edge into the same node`);
    } else if (!t) out.push(`${name(e)}: does not land on a side center`);
    if (from.shape === 'decision' && s === 'N') out.push(`${name(e)}: decision exits N`);
    // A5: never more than three bends; never a jog shorter than 10px.
    if (p.length - 2 > 3) out.push(`${name(e)}: ${p.length - 2} bends`);
    for (let i = 1; i < p.length; i++) {
      const len = Math.abs(p[i].x - p[i - 1].x) + Math.abs(p[i].y - p[i - 1].y);
      if (len < 10) out.push(`${name(e)}: ${len}px jog`);
    }
  }
  // A4: one exit per side; a side is never both exit and entry.
  const use = new Map<string, { in: number; out: number }>();
  const bump = (k: string, f: 'in' | 'out') => {
    const u = use.get(k) ?? { in: 0, out: 0 };
    u[f]++; use.set(k, u);
  };
  const degree = new Map<string, number>();
  for (const e of doc.edges) {
    if (e.from === e.to) continue;
    const p = pts(doc, routes, e);
    bump(`${e.from}:${sideAt(doc.nodes.get(e.from)!, p[0])}`, 'out');
    if (!findRoute(routes, doc, e)!.noArrow) bump(`${e.to}:${sideAt(doc.nodes.get(e.to)!, p[p.length - 1])}`, 'in');
    degree.set(e.from, (degree.get(e.from) ?? 0) + 1);
    degree.set(e.to, (degree.get(e.to) ?? 0) + 1);
  }
  for (const [k, u] of use) {
    const id = k.split(':')[0];
    if ((degree.get(id) ?? 0) > 4) continue;   // more edges than sides: sharing is unavoidable
    // A4 exception: in TB, 3+ branches of a decision share the East tip's line.
    const sharedEast = k.endsWith(':E') && routedEdges(doc, routes).some((a, i, all) =>
      all.some(b => b !== a && a.from === id && sharedRightBranch(doc, routes, a, b)));
    if (u.out > 1 && !sharedEast) out.push(`${doc.nodes.get(id)!.label}: ${u.out} exits on side ${k.split(':')[1]}`);
    if (u.out > 0 && u.in > 0) out.push(`${doc.nodes.get(id)!.label}: side ${k.split(':')[1]} both exit and entry`);
  }
  // Correctness invariants; joins into one target (A6) are allowed to share.
  for (const v of routeViolations(doc, routes)) {
    if (/share a (port|trunk)/.test(v)) continue;
    // A merge ends on the trunk, which may run inside the target's margin.
    if (/arrives from inside its target/.test(v) && doc.edges.some(e => findRoute(routes, doc, e)!.noArrow && v.startsWith(edgeName(doc, e.from, e.to, e.condition)))) continue;
    out.push(v);
  }
  return out;
}

const fixtures = readdirSync(FIXTURES).filter(f => f.endsWith('.flow')).map(f => f.replace(/\.flow$/, ''));
// The benchmark declares `#decision Done?` twice, merging two diamonds into
// one node with six edges: more edges than a diamond has tips.
const OVERLOADED = new Set(['textografo-benchmark', 'textografo-benchmark-dagre']);

describe('v2 engine: aesthetic rules on every fixture', () => {
  for (const f of fixtures) {
    it(f, () => {
      const { doc, routes } = load(f);
      for (const r of routes.values()) for (const p of r.waypoints ?? []) {
        expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
      }
      const v = aestheticViolations(doc, routes);
      if (OVERLOADED.has(f)) expect(v.filter(x => !x.startsWith('Done?'))).toEqual([]);
      else expect(v).toEqual([]);
    });
  }
});

describe("v2 engine: kilrkrow's Workplace Security SOP", () => {
  const { doc, routes } = load('security-sop');
  const node = (prefix: string) => [...doc.nodes.values()].find(n => n.label.startsWith(prefix))!;
  const edge = (a: string, b: string) => doc.edges.find(e => e.from === node(a).id && e.to === node(b).id)!;

  it('side-step (A7): "no" leaves the E tip and lands on the top center of "Employee registers"', () => {
    const p = pts(doc, routes, edge('Pre-registered', 'Employee registers'));
    expect(sideAt(node('Pre-registered'), p[0])).toBe('E');
    expect(sideAt(node('Employee registers'), p[p.length - 1])).toBe('N');
    expect(p.length).toBe(3); // one bend
  });

  it('side-step (A7): "Employee registers" sits beside "Show government ID" and feeds its side', () => {
    expect(node('Employee registers').y).toBe(node('Show government ID').y);
    const p = pts(doc, routes, edge('Employee registers', 'Show government ID'));
    expect(p.length).toBe(2); // one straight horizontal
    expect(sideAt(node('Employee registers'), p[0])).toBe('W');
    expect(sideAt(node('Show government ID'), p[1])).toBe('E');
  });

  it('columns (A3): "yes" runs straight down to "Show government ID"', () => {
    const p = pts(doc, routes, edge('Pre-registered', 'Show government ID'));
    expect(p.length).toBe(2);
    expect(p[0].x).toBe(p[1].x);
  });

  it('columns (A3): the main chain is one straight vertical per edge', () => {
    for (const [a, b] of [
      ['Show government ID', 'Issued temporary'], ['Issued temporary', 'Access to PPA'],
      ['Notify immediate', 'Is it an active'], ['Forward report', 'Risk Management investigates'],
    ]) {
      const p = pts(doc, routes, edge(a, b));
      expect(p.length).toBe(2);
      expect(p[0].x).toBe(p[1].x);
    }
  });

  it('long labels wrap (A10)', () => {
    expect(node('Complete Security/Loss').labelLines?.length).toBe(2);
    expect(node('Pre-registered').labelLines?.length).toBe(2);
  });
});

describe('v2 engine: switch', () => {
  const src = readFileSync(join(FIXTURES, 'security-sop.flow'), 'utf8');
  const n = (doc: FlowDocument, p: string) => [...doc.nodes.values()].find(x => x.label.startsWith(p))!;

  it('v2 is the default', () => {
    const doc = parse(src);
    layoutDocument(doc);
    routeEdges(doc);
    expect(n(doc, 'Employee registers').y).toBe(n(doc, 'Show government ID').y);
  });

  it('@engine classic switches back to the classic engine', () => {
    const doc = parse('@engine classic\n' + src.replace(/^---[\s\S]*?---\n/, ''));
    layoutDocument(doc);
    const routes = routeEdges(doc);
    // The classic dagre fallback does not put the side-stepped node beside its target.
    expect(n(doc, 'Employee registers').y).not.toBe(n(doc, 'Show government ID').y);
    expect(routes.size).toBe(doc.edges.length);
  });
});
