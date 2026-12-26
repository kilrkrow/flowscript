/**
 * Issue #78 changes top-to-bottom diagrams without lanes only. Swimlane
 * diagrams keep master's node positions, routes and label positions.
 */

import { describe, it, expect } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parse } from '../src/parser/parser.js';
import { layoutDocument } from '../src/layout/dagre-layout.js';
import { routeEdges, findRoute } from '../src/layout/router.js';
import { MASTER_SWIMLANES } from './helpers/master-swimlanes-78.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(__dirname, 'fixtures');

function setDir(src: string, d: string): string {
  return /^@direction\s+\w+/m.test(src) ? src.replace(/^@direction\s+\w+/m, '@direction ' + d) : '@direction ' + d + '\n' + src;
}

const sources: Record<string, string> = {};
for (const f of readdirSync(FIXTURES).filter(f => f.endsWith('.flow'))) sources[f.replace(/\.flow$/, '')] = readFileSync(join(FIXTURES, f), 'utf8');
const ed = readFileSync(join(__dirname, '..', 'editor', 'index.html'), 'utf8');
const examples = new Function('return ' + ed.match(/const EXAMPLES = (\{[\s\S]*?\n\});/)![1])() as Record<string, string>;
for (const [k, v] of Object.entries(examples)) sources['editor-' + k] = v;

const r2 = (n: number) => Math.round(n * 100) / 100;

describe('#78 swimlane diagrams stay identical to master', () => {
  for (const key of Object.keys(MASTER_SWIMLANES)) {
    const [name, d] = key.split('|');
    it(key, () => {
      const doc = parse(setDir(sources[name], d));
      doc.directives.push({ key: 'engine', value: 'v2' });
      layoutDocument(doc);
      const routes = routeEdges(doc);
      const nodes = [...doc.nodes.values()].map(n => [n.id, +n.x!.toFixed(2), +n.y!.toFixed(2), n.width, n.height]);
      const edges = doc.edges.map(e => {
        const r = findRoute(routes, doc, e);
        return [`${e.from}->${e.to}:${e.condition ?? ''}`, (r?.waypoints ?? []).map(p => [r2(p.x), r2(p.y)]), r?.labelPosition ? [r2(r.labelPosition.x), r2(r.labelPosition.y)] : null];
      });
      expect(nodes).toEqual(MASTER_SWIMLANES[key].nodes);
      expect(edges).toEqual(MASTER_SWIMLANES[key].edges);
    });
  }
});
