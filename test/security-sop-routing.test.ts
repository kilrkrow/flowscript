/**
 * Regression test: Workplace Security SOP (test/fixtures/security-sop.flow).
 *
 * This diagram has two independent procedures, so the grid layout needs
 * W2/E2 side columns and falls back to dagre. Every edge is then routed
 * by the dagre-mode orthogonal router. The 12 cases below are the
 * routing errors marked up on the generated SVG (Dec 2026).
 */

import { describe, it, expect } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parse } from '../src/parser/parser.js';
import { layoutDocument, getGridMeta } from './helpers/classic.js';
import { routeEdges } from '../src/layout/router.js';
import type { FlowDocument } from '../src/parser/ast.js';
import type { RouteResult } from '../src/layout/router.js';
import {
  routeViolations, routedEdges, edgeViolations, crossings, type RoutedEdge,
} from './helpers/route-invariants.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(__dirname, 'fixtures');

function load(name: string): { doc: FlowDocument; routes: Map<string, RouteResult> } {
  const doc = parse(readFileSync(join(FIXTURES, `${name}.flow`), 'utf8'));
  layoutDocument(doc);
  return { doc, routes: routeEdges(doc) };
}

const { doc, routes } = load('security-sop');
const edges = routedEdges(doc, routes);

function id(labelPrefix: string): string {
  for (const [nid, n] of doc.nodes) if (n.label.startsWith(labelPrefix)) return nid;
  throw new Error(`no node "${labelPrefix}"`);
}
function edge(from: string, to: string, cond?: string): RoutedEdge {
  const f = id(from), t = id(to);
  const e = edges.find(e => e.from === f && e.to === t && (cond === undefined || e.condition === cond));
  if (!e) throw new Error(`no edge ${from} -> ${to}`);
  return e;
}
const clean = (e: RoutedEdge) => expect(edgeViolations(doc, e)).toEqual([]);
const endPt = (e: RoutedEdge) => e.wp[e.wp.length - 1];
const near = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y) < 4;

describe('security-sop: dagre-fallback routing', () => {
  it('takes the dagre fallback path (no grid meta)', () => {
    expect(getGridMeta(doc)).toBeUndefined();
  });

  it('has no invariant violations', () => {
    expect(routeViolations(doc, routes)).toEqual([]);
  });

  it('#1 yes (Pre-registered → Show ID) does not run through "Employee registers"', () => {
    clean(edge('Pre-registered', 'Show government ID', 'yes'));
  });

  it('#2 Employee registers → Show ID leaves and enters on the facing sides', () => {
    clean(edge('Employee registers', 'Show government ID'));
  });

  it('#3 no (active crime?) leaves the diamond cleanly and avoids "Dial 2222"', () => {
    clean(edge('Is it an active crime', 'Complete Security', 'no'));
  });

  it('#4 no (PPA/VOA?) does not double back through the diamond', () => {
    clean(edge('Access to PPA', 'Enter facility', 'no'));
  });

  it('#5 PPA yes → Obtain approvals and Obtain approvals → Enter facility use different ports', () => {
    const into = edge('Access to PPA', 'Obtain required', 'yes');
    const out = edge('Obtain required', 'Enter facility');
    expect(near(endPt(into), out.wp[0])).toBe(false);
  });

  it('#6 no (law enforcement/HR?) avoids "Coordinate…"', () => {
    clean(edge('Involves law enforcement', 'Implement corrective', 'no'));
  });

  it('#7 Coordinate → Implement leaves and enters on the facing sides', () => {
    clean(edge('Coordinate with law', 'Implement corrective'));
  });

  it('#8 Implement → End does not run through "Report to Risk Mgmt"', () => {
    clean(edge('Implement corrective', 'End'));
  });

  it('#9 Report to Risk Mgmt → End is clean and does not share End\'s port with #8', () => {
    const a = edge('Report to Risk Management', 'End');
    clean(a);
    expect(near(endPt(a), endPt(edge('Implement corrective', 'End')))).toBe(false);
  });

  it('#10 no (After-hours) → End avoids "Report to Risk Mgmt" and its label is off any crossing', () => {
    const e = edge('After-hours', 'End', 'no');
    clean(e);
    const p = e.route.labelPosition;
    for (const c of crossings(edges)) {
      expect(Math.abs(c.x - p.x) < 10 && Math.abs(c.y - p.y) < 10).toBe(false);
    }
  });

  it('#11 Check in → End enters End from outside', () => {
    clean(edge('Check in with', 'End'));
  });

  it('#12 Start → Visitor arriving leaves room for the arrow (no corner clip)', () => {
    clean(edge('Start', 'Visitor or contractor'));
    const e = edge('Start', 'Visitor or contractor');
    const n = e.wp.length;
    const lastLen = Math.hypot(e.wp[n - 1].x - e.wp[n - 2].x, e.wp[n - 1].y - e.wp[n - 2].y);
    expect(lastLen).toBeGreaterThanOrEqual(16);
  });
});

describe('dagre-mode fixtures stay clean', () => {
  const dagreFixtures = readdirSync(FIXTURES)
    .filter(f => f.endsWith('.flow'))
    .map(f => f.replace(/\.flow$/, ''))
    .filter(name => {
      const { doc } = load(name);
      return !getGridMeta(doc) && doc.lanes.length === 0;
    });

  // textografo-benchmark-dagre declares `#decision Done?` twice, so both
  // merge into one diamond with four branches and two inbound edges: six
  // connections on four tips cannot all be clean. Only that node may fail.
  const overloaded: Record<string, string> = { 'textografo-benchmark-dagre': 'Done?' };

  // Known classic-engine flaw: both arrows into this box stop at the middle
  // of its height instead of its top edge. Layout v2 draws them correctly.
  const known: Record<string, string[]> = {
    'cber-grok': [
      'Contact PSC by phone immed… → PSC evaluates notification…: last segment arrives from inside its target',
      'Forward to PSC (CBERshorta… → PSC evaluates notification…: last segment arrives from inside its target',
    ],
  };

  for (const name of dagreFixtures) {
    it(`${name} has no invariant violations`, () => {
      const { doc, routes } = load(name);
      const v = routeViolations(doc, routes);
      const node = overloaded[name];
      if (node) {
        expect(v.filter(s => !s.includes(`${node} →`) && !s.includes(`"${node}"`))).toEqual([]);
      } else {
        expect(v).toEqual(known[name] ?? []);
      }
    });
  }
});
