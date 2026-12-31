/**
 * v2 layout: a line that runs along the outside of a #group keeps 16px from
 * its border (it used to run 8px away, or closer), on every side.
 */

import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { parse } from '../src/parser/parser.js';
import { layoutDocument } from '../src/layout/dagre-layout.js';
import { routeEdges, edgeId } from '../src/layout/router.js';
import { setDirective } from '../src/language/directives.js';
import { routeViolations } from './helpers/route-invariants.js';

const CLEAR = 16;
const fixture = (f: string) => readFileSync(join(import.meta.dir, `fixtures/${f}.flow`), 'utf-8');

// A step beside the group whose line turns back into it, in the gap between them.
const NEIGHBOR = `
@direction TB

#start Request arrives

#group Review desk
  #decision Form complete?
    -> yes: Look up the budget
    -> no: Send it back
  Look up the budget
  #decision Within budget?
    -> yes: Assign a reviewer
    -> no: Ask for a smaller amount
  Assign a reviewer

Request arrives -> Form complete?
Assign a reviewer -> Close the request

Send it back -> Close the request

Ask for a smaller amount -> Look up the budget

#end Close the request
`;

type Side = 'left' | 'right' | 'top' | 'bottom';
interface Run { edge: string; side: Side; gap: number }

/** Every stretch of a line that runs beside a group, on its border or up to 40px outside it. */
function runsBeside(src: string): { runs: Run[]; violations: string[] } {
  const doc = parse(src);
  doc.directives.push({ key: 'engine', value: 'v2' });
  layoutDocument(doc);
  const routes = routeEdges(doc);
  const runs: Run[] = [];
  doc.edges.forEach((e, i) => {
    const pts = routes.get(edgeId(i, e))!.waypoints!;
    const edge = `${doc.nodes.get(e.from)!.label} -> ${doc.nodes.get(e.to)!.label}`;
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k];
      for (const g of doc.groups) {
        const x0 = g.x! - g.width! / 2, x1 = g.x! + g.width! / 2, y0 = g.y! - g.height! / 2, y1 = g.y! + g.height! / 2;
        const add = (side: Side, gap: number) => { if (gap > -10 && gap <= 40) runs.push({ edge, side, gap }); };
        if (a.x === b.x && Math.max(a.y, b.y) > y0 && Math.min(a.y, b.y) < y1) {
          add('left', x0 - a.x); add('right', a.x - x1);
        } else if (a.y === b.y && Math.max(a.x, b.x) > x0 && Math.min(a.x, b.x) < x1) {
          add('top', y0 - a.y); add('bottom', a.y - y1);
        }
      }
    }
  });
  return { runs, violations: routeViolations(doc, routes) };
}

describe('v2 lines beside a group', () => {
  it('keep 16px from the border on the left and on the right', () => {
    const { runs, violations } = runsBeside(fixture('group-clearance'));
    const gap = (side: Side) => runs.filter(r => r.side === side).map(r => [r.edge, Math.round(r.gap)]);
    expect(gap('left')).toEqual([['Form complete? -> Log the request', CLEAR]]);
    expect(gap('right')).toEqual([['Log the request -> Archive the request', CLEAR]]);
    expect(violations).toEqual([]);
  });

  it('get a wider column gap when a neighboring step leaves no room', () => {
    const { runs, violations } = runsBeside(NEIGHBOR);
    const right = runs.filter(r => r.side === 'right');
    expect(right.map(r => r.edge)).toContain('Ask for a smaller amount -> Look up the budget');
    for (const r of right) expect(r.gap).toBeGreaterThanOrEqual(CLEAR - 0.5);
    expect(violations).toEqual([]);
  });

  for (const f of ['group-clearance', 'user-request', 'psim-groups', 'grok-gsoc']) {
    for (const dir of ['TB', 'BT', 'LR', 'RL']) {
      it(`${f} ${dir}: no line closer than 16px on any side`, () => {
        const { runs } = runsBeside(setDirective(fixture(f), 'direction', dir));
        expect(runs.filter(r => r.gap < CLEAR - 0.5)).toEqual([]);
      });
    }
  }
});
