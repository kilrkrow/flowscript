import { readFileSync } from 'node:fs';
import { parse } from '../src/parser/parser.js';
import { layoutDocument } from '../src/layout/dagre-layout.js';
import { routeEdges } from '../src/layout/router.js';

const fixture = process.argv[2] ?? 'cber-shortage-clean';
const doc = parse(readFileSync(`./test/fixtures/${fixture}.flow`, 'utf8'));
layoutDocument(doc);
const routes = routeEdges(doc);

const M = 8;
const boxes = [...doc.nodes.values()].map(n => ({
  id: n.id, label: n.label,
  x1: n.x! - n.width!/2 - M, y1: n.y! - n.height!/2 - M, x2: n.x! + n.width!/2 + M, y2: n.y! + n.height!/2 + M,
}));

function segHitsBox(a: {x:number;y:number}, b: {x:number;y:number}, bx: typeof boxes[0]) {
  // orthogonal segments only
  const lo = (p:number,q:number)=>Math.min(p,q), hi=(p:number,q:number)=>Math.max(p,q);
  const sx1=lo(a.x,b.x), sx2=hi(a.x,b.x), sy1=lo(a.y,b.y), sy2=hi(a.y,b.y);
  const ox = Math.min(sx2,bx.x2) - Math.max(sx1,bx.x1);
  const oy = Math.min(sy2,bx.y2) - Math.max(sy1,bx.y1);
  return ox > 1 && oy > 1;
}

let pierces = 0, nonFinite = 0;
routes.forEach((r, key) => {
  const e = doc.edges[parseInt(key.split(':')[0],10)];
  const wp = r.waypoints;
  if (!wp) return;
  for (const p of wp) if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) { nonFinite++; console.log(`NONFINITE ${e.from}->${e.to}`); }
  for (let s = 0; s < wp.length - 1; s++) {
    const isTerminal = s === 0 || s === wp.length - 2;
    for (const bx of boxes) {
      if (bx.id === e.from || bx.id === e.to) continue;
      if (segHitsBox(wp[s], wp[s+1], bx)) {
        if (isTerminal) continue;
        pierces++;
        console.log(`PIERCE  ${doc.nodes.get(e.from)!.label.slice(0,32)} -> ${doc.nodes.get(e.to)!.label.slice(0,32)}`);
        console.log(`        seg (${wp[s].x.toFixed(0)},${wp[s].y.toFixed(0)})-(${wp[s+1].x.toFixed(0)},${wp[s+1].y.toFixed(0)})  hits  "${bx.label.slice(0,40)}"`);
      }
    }
  }
});

// port stacking
const ports = new Map<string, string[]>();
routes.forEach((r,key)=>{
  const e = doc.edges[parseInt(key.split(':')[0],10)]; const wp = r.waypoints; if(!wp||!wp.length) return;
  const s=wp[0], t=wp[wp.length-1];
  for (const [nid, p] of [[e.from,s],[e.to,t]] as const) {
    const k = `${nid}@${(p as any).x.toFixed(1)},${(p as any).y.toFixed(1)}`;
    ports.set(k, [...(ports.get(k)??[]), `${e.from}->${e.to}`]);
  }
});
let stacked=0;
for (const [k,v] of ports) if (v.length>1) { stacked++; console.log(`STACKED ${k}: ${v.join(' | ')}`); }

console.log(`\n${fixture}: pierces=${pierces} nonFinite=${nonFinite} stackedPorts=${stacked} edges=${doc.edges.length}`);
