/**
 * Does the 50%-arc-length rule actually place labels well?
 * Failure mode: the midpoint lands on/near a CORNER, or on a segment
 * too short to host the label — so the text straddles a bend.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '../src/parser/parser.js';
import { layoutDocument } from '../src/layout/dagre-layout.js';
import { routeEdges } from '../src/layout/router.js';

const CHAR_W = 6.2, PAD = 8;   // matches the label halo rect in the SVG

let tot = 0, nearCorner = 0, tooShort = 0, worstCases: string[] = [];
for (const file of readdirSync('./test/fixtures').filter(f=>f.endsWith('.flow'))) {
  const doc = parse(readFileSync(`./test/fixtures/${file}`,'utf8'));
  layoutDocument(doc); const routes = routeEdges(doc);
  routes.forEach((r, key) => {
    const i = parseInt(key.split(':')[0],10);
    const e = doc.edges[i];
    const text = e?.condition ?? e?.label; if (!text) return;
    const wp = r.waypoints; if (!wp || wp.length < 2) return;
    const w = text.length * CHAR_W + PAD*2;
    const L = r.labelPosition;
    tot++;
    // nearest vertex distance
    let dmin = Infinity;
    for (const p of wp) dmin = Math.min(dmin, Math.hypot(p.x-L.x, p.y-L.y));
    // which segment hosts it, and is that segment long enough?
    let host = -1, hostLen = 0;
    for (let s=0;s<wp.length-1;s++){
      const a=wp[s],b=wp[s+1];
      const on = (Math.abs(a.x-b.x)<0.5 && Math.abs(L.x-a.x)<2 && L.y>=Math.min(a.y,b.y)-2 && L.y<=Math.max(a.y,b.y)+2)
              || (Math.abs(a.y-b.y)<0.5 && Math.abs(L.y-a.y)<2 && L.x>=Math.min(a.x,b.x)-2 && L.x<=Math.max(a.x,b.x)+2);
      if(on){ host=s; hostLen=Math.hypot(b.x-a.x,b.y-a.y); break; }
    }
    if (dmin < w/2) { nearCorner++;
      worstCases.push(`${file.replace('.flow','').padEnd(24)} "${text}" ${dmin.toFixed(0)}px from a corner (needs ${(w/2).toFixed(0)})`); }
    if (host>=0 && hostLen < w) tooShort++;
  });
}
console.log(`labelled edges                : ${tot}`);
console.log(`label overhangs a corner      : ${nearCorner}  (${(100*nearCorner/tot).toFixed(0)}%)`);
console.log(`host segment shorter than text: ${tooShort}  (${(100*tooShort/tot).toFixed(0)}%)`);
console.log('\nworst offenders:');
console.log(worstCases.slice(0,10).join('\n'));
