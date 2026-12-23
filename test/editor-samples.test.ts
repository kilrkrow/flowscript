/**
 * The live editors (docs/editor.html, editor/index.html, server/ui/editor.html)
 * share one set of examples and one theme list, always render with layout
 * engine v2, and every example lays out cleanly under v2.
 */

import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { parse } from '../src/parser/parser.js';
import { layoutDocument } from '../src/layout/dagre-layout.js';
import { routeEdges } from '../src/layout/router.js';
import { render } from '../src/index.js';
import { listThemes, resolveTheme } from '../src/themes/index.js';
import { hasLanes, setDirective } from '../src/language/directives.js';
import { TITLE_POSITIONS } from '../src/render/svg.js';
import { routeViolations, routedEdges, edgeName } from './helpers/route-invariants.js';
import { findRoute } from '../src/layout/router.js';
import { sharedRightBranch, namesPair } from './helpers/shared-right-branch.js';

const ROOT = join(import.meta.dir, '..');
const PAGES = ['docs/editor.html', 'editor/index.html', 'server/ui/editor.html'];

function examplesOf(html: string): Record<string, string> {
  const m = html.match(/const EXAMPLES = (\{[\s\S]*?\n\});/);
  if (!m) throw new Error('no EXAMPLES block');
  return new Function(`return ${m[1]}`)();
}

function optionValues(html: string, selectId: string): string[] {
  const m = html.match(new RegExp(`<select id="${selectId}"[^>]*>([\\s\\S]*?)</select>`));
  if (!m) throw new Error(`no #${selectId} select`);
  return [...m[1].matchAll(/<option value="([^"]*)"/g)].map(o => o[1]).filter(Boolean);
}

const pages = PAGES.map(p => ({ path: p, html: readFileSync(join(ROOT, p), 'utf-8') }));
const examples = examplesOf(pages[0].html);

describe('live editor pages', () => {
  for (const { path, html } of pages) {
    it(`${path}: no layout engine choice, always v2`, () => {
      expect(html).not.toContain('id="layoutEngine"');
      expect(html).not.toContain('fs-layout-engine');
      expect(html).toContain("engine: 'v2'");
    });

    it(`${path}: examples match the shared set and the dropdown`, () => {
      expect(examplesOf(html)).toEqual(examples);
      expect(optionValues(html, 'examples')).toEqual(Object.keys(examples));
    });

    it(`${path}: theme dropdown lists every built-in theme`, () => {
      expect(optionValues(html, 'diagramTheme').sort()).toEqual(listThemes().sort());
    });

    it(`${path}: direction dropdown offers every direction, and the menus drive the source`, () => {
      expect(optionValues(html, 'diagramDirection')).toEqual(['TB', 'LR', 'BT', 'RL']);
      expect(html).toContain('attachDiagramMenus(editor, fs, diagramMenus)');
      expect(html).toContain('syncDiagramMenus(fs, source, diagramMenus)');
      expect(html).toContain('editor.setValue(withPickedTheme(fs, EXAMPLES[key]))');
    });

    it(`${path}: title dropdown offers every title position`, () => {
      expect(optionValues(html, 'titlePosition')).toEqual(TITLE_POSITIONS);
    });
  }
});

describe('editor examples', () => {
  it('cover swimlanes, groups, every shape, LR, retry edges and edge labels', () => {
    const all = Object.values(examples).join('\n');
    for (const kw of ['#lane', '#group', '#start', '#end', '#decision', '#subprocess', '#io',
      '#data', '#circle', '#note', '#manual', '#delay', '@direction LR', '~>', ': "']) {
      expect(all).toContain(kw);
    }
  });

  for (const [name, src] of Object.entries(examples)) {
    it(`${name} lays out cleanly under v2`, () => {
      const doc = parse(src);
      doc.directives = doc.directives.filter(d => d.key !== 'engine');
      doc.directives.push({ key: 'engine', value: 'v2' });
      layoutDocument(doc);
      const routes = routeEdges(doc);
      // A4 exception (issue #78): branches that share the line out of a TB
      // decision's East tip share its port and that first stretch only.
      const all = routedEdges(doc, routes);
      const v = routeViolations(doc, routes).filter(x =>
        !all.some(a => all.some(b => b !== a && namesPair(x, a, b) && sharedRightBranch(doc, routes, a, b))) &&
        // A6 merge (as the fixture checks already allow): a joined edge ends
        // on the trunk, so its last segment need not point into the target.
        !(/arrives from inside its target/.test(x) && doc.edges.some(e => routes && findRoute(routes, doc, e)!.noArrow &&
          x.startsWith(edgeName(doc, e.from, e.to, e.condition)) && doc.edges.some(o => o !== e && o.to === e.to &&
          !findRoute(routes, doc, o)!.noArrow && endsOn(findRoute(routes, doc, e)!.waypoints!, findRoute(routes, doc, o)!.waypoints!)))));
      expect(v).toEqual([]);
    });
  }
});

describe('direction menu', () => {
  // The menu turns off LR and RL for swimlanes; everything it offers must draw cleanly.
  for (const [name, src] of Object.entries(examples)) {
    for (const dir of hasLanes(src) ? ['TB', 'BT'] : ['TB', 'LR', 'BT', 'RL']) {
      it(`${name} lays out cleanly ${dir}`, () => {
        const doc = parse(setDirective(src, 'direction', dir));
        doc.directives = doc.directives.filter(d => d.key !== 'engine');
        doc.directives.push({ key: 'engine', value: 'v2' });
        layoutDocument(doc);
        expect(routeViolations(doc, routeEdges(doc))).toEqual([]);
      });
    }
  }
});

describe('built-in themes', () => {
  it('every listed theme resolves to itself and renders the examples', () => {
    for (const name of listThemes()) {
      const theme = resolveTheme(name);
      expect(theme.name).toBe(name);
      for (const src of Object.values(examples)) {
        expect(render(src, { engine: 'v2', theme })).toContain('<svg');
      }
    }
  });

  it('lane and group labels take their colors from the theme', () => {
    const fills = (svg: string, cls: string) =>
      [...svg.matchAll(new RegExp(`<text[^>]*fill="([^"]+)"[^>]*class="${cls}"`, 'g'))].map(m => m[1]);
    const indigo = resolveTheme('indigo');
    const lanes = fills(render(examples.swimlanes, { engine: 'v2', theme: indigo }), 'fs-lane-label');
    const groups = fills(render(examples.groups, { engine: 'v2', theme: indigo }), 'fs-group-label');
    expect(lanes.length).toBe(4);
    expect(groups.length).toBe(3);
    expect(new Set([...lanes, ...groups])).toEqual(new Set(indigo.lane.labelColors));
  });
});

type Pt = { x: number; y: number };
function endsOn(p: Pt[], trunk: Pt[]): boolean {
  const q = p[p.length - 1];
  return trunk.some((b, i) => {
    if (i === 0) return false;
    const a = trunk[i - 1];
    return a.x === b.x ? Math.abs(q.x - a.x) < 0.5 && q.y >= Math.min(a.y, b.y) - 0.5 && q.y <= Math.max(a.y, b.y) + 0.5
      : Math.abs(q.y - a.y) < 0.5 && q.x >= Math.min(a.x, b.x) - 0.5 && q.x <= Math.max(a.x, b.x) + 0.5;
  });
}
