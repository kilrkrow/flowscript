/**
 * Issue #78: in top-to-bottom diagrams without swimlanes, Start must not sit
 * clearly right of centre. The layout is first built as on master; only when
 * that puts Start's centre past two thirds of the diagram's width do side
 * branches open to the right. Balanced diagrams, and diagrams already left,
 * keep master's layout.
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
import { MASTER_SAMPLES } from './helpers/master-samples-78.js';
import { MASTER_BALANCED_TB } from './helpers/master-balanced-78.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(__dirname, 'fixtures');
const SAMPLES = join(FIXTURES, 'issue-78');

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
const sampleSrc = (f: string) => readFileSync(join(SAMPLES, `${f}.flow`), 'utf8');

const EDITOR: Record<string, string> = (() => {
  const ed = readFileSync(join(__dirname, '..', 'editor', 'index.html'), 'utf8');
  const block = ed.match(/const EXAMPLES = (\{[\s\S]*?\n\});/)![1];
  return new Function('return ' + block)();
})();

function startNode(doc: FlowDocument): FlowNode {
  const nodes = [...doc.nodes.values()];
  return nodes.find(n => n.shape === 'start') ?? nodes[0];
}

/** Start's centre as a share of the width spanned by all boxes (0 = left edge, 1 = right edge). */
function startShare(doc: FlowDocument): number {
  const nodes = [...doc.nodes.values()];
  const s = startNode(doc);
  const x0 = Math.min(...nodes.map(n => n.x! - n.width! / 2));
  const x1 = Math.max(...nodes.map(n => n.x! + n.width! / 2));
  return (s.x! - x0) / (x1 - x0);
}

// Diagrams whose Start sat clearly right of centre on master (over 73% across).
const BIASED: [string, () => string][] = [
  ...['decision-back-edges', 'learning-flow', 'psim-groups', 'registration', 'textografo-benchmark', 'textografo-benchmark-dagre']
    .map(f => [f, () => src(f)] as [string, () => string]),
  ...['security', 'registration', 'deploy', 'groups', 'shapes', 'benchmark', 'minimal']
    .map(k => [`editor-${k}`, () => EDITOR[k]] as [string, () => string]),
  ['security-fixes', () => sampleSrc('security-fixes')],
];

describe('#78 TB: a diagram whose Start was right of centre no longer has it right of centre', () => {
  for (const [name, get] of BIASED) {
    it(name, () => {
      const { doc } = load(get());
      expect(doc.lanes.length).toBe(0);
      expect(startShare(doc)).toBeLessThanOrEqual(0.5);
    });
  }
});

function snapshot(doc: FlowDocument, routes: Map<string, RouteResult>) {
  const r2 = (p: { x: number; y: number }) => [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100];
  return {
    nodes: [...doc.nodes.values()].map(n => [n.id, +n.x!.toFixed(2), +n.y!.toFixed(2)]),
    edges: doc.edges.map(e => {
      const r = findRoute(routes, doc, e);
      return [`${e.from}->${e.to}:${e.condition ?? ''}`, (r?.waypoints ?? []).map(r2), r?.labelPosition ? r2(r.labelPosition) : null];
    }),
  };
}

// Diagrams that were balanced (or left) on master keep master's drawing exactly.
const BALANCED: string[] = ['grok-gsoc', 'multi-branch-decision', 'security-sop', 'duplicate-edges', 'incident-response',
  'line-jumps', 'retry-edges', 'self-loop', 'user-request'];

describe('#78 TB: balanced diagrams keep master node positions', () => {
  for (const f of BALANCED) {
    it(f, () => {
      const { doc } = load(src(f));
      expect([...doc.nodes.values()].map(n => [n.id, +n.x!.toFixed(2), +n.y!.toFixed(2)])).toEqual(MASTER_BALANCED_TB[f]);
    });
  }
});

describe('#78 samples: balanced ones match master, the biased one is fixed', () => {
  for (const f of ['reading-tracker', 'idea-to-pull-request']) {
    it(`${f}: balanced, Start near the middle, positions, routes and labels identical to master`, () => {
      const { doc, routes } = load(sampleSrc(f));
      expect(getDirection(parse(sampleSrc(f)))).toBe('TB');
      const share = startShare(doc);
      expect(share).toBeGreaterThan(0.4);
      expect(share).toBeLessThan(0.6);
      expect(snapshot(doc, routes)).toEqual(MASTER_SAMPLES[f]);
    });
  }
  it('security-fixes: Start no longer right of centre', () => {
    const { doc } = load(sampleSrc('security-fixes'));
    expect(startShare(doc)).toBeLessThanOrEqual(0.5);
  });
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
