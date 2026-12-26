/**
 * Invariant 7 (proposed): NO COLLINEAR OVERLAP.
 *
 * Two *parallel* segments from *different* edges must not share a
 * centreline within EPS px over more than MIN_EXTENT px of common range.
 * Distinct from invariant 1 (segment vs node) and invariant 4 (two edges
 * at one port). This is the one that makes two edges render as one line.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '../src/parser/parser.js';
import { layoutDocument } from '../src/layout/dagre-layout.js';
import { routeEdges } from '../src/layout/router.js';

const DIR = process.argv[2] ?? './test/fixtures';
const EPS = 3;          // centrelines this close read as one line
const MIN_EXTENT = 12;  // shared run length that is actually visible

type Seg = { edge: string; axis: 'V'|'H'; at: number; lo: number; hi: number };

function segments(doc: any, routes: Map<string, any>): Seg[] {
  const out: Seg[] = [];
  routes.forEach((r, key) => {
    const wp = r.waypoints; if (!wp) return;
    for (let i = 0; i < wp.length - 1; i++) {
      const a = wp[i], b = wp[i + 1];
      if (Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) > 0.5)
        out.push({ edge: key, axis: 'V', at: a.x, lo: Math.min(a.y,b.y), hi: Math.max(a.y,b.y) });
      else if (Math.abs(a.y - b.y) < 0.5 && Math.abs(a.x - b.x) > 0.5)
        out.push({ edge: key, axis: 'H', at: a.y, lo: Math.min(a.x,b.x), hi: Math.max(a.x,b.x) });
    }
  });
  return out;
}

let grand = 0;
const rows: string[] = [];
for (const file of readdirSync(DIR).filter(f => f.endsWith('.flow'))) {
  const name = file.replace('.flow','');
  const doc = parse(readFileSync(`${DIR}/${file}`,'utf8'));
  layoutDocument(doc);
  const routes = routeEdges(doc);
  const segs = segments(doc, routes);
  let v = 0, h = 0, worst = 0;
  for (let i = 0; i < segs.length; i++) for (let j = i+1; j < segs.length; j++) {
    const A = segs[i], B = segs[j];
    if (A.edge === B.edge) continue;
    if (A.axis !== B.axis) continue;
    if (Math.abs(A.at - B.at) > EPS) continue;
    const ext = Math.min(A.hi,B.hi) - Math.max(A.lo,B.lo);
    if (ext <= MIN_EXTENT) continue;
    if (A.axis === 'V') v++; else h++;
    worst = Math.max(worst, ext);
  }
  grand += v + h;
  rows.push(`${name.padEnd(28)} segs=${String(segs.length).padStart(3)}  overlapsV=${String(v).padStart(2)} overlapsH=${String(h).padStart(2)}  longest=${worst.toFixed(0)}px`);
}
console.log(rows.join('\n'));
console.log(`\nTOTAL collinear overlaps across corpus: ${grand}`);
