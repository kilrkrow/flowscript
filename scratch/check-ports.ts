import { readFileSync } from 'node:fs';
import { parse } from '../src/parser/parser.js';
import { layoutDocument } from '../src/layout/dagre-layout.js';
import { routeEdges } from '../src/layout/router.js';

const fixture = process.argv[2] ?? 'cber-shortage-clean';
const doc = parse(readFileSync(`./test/fixtures/${fixture}.flow`, 'utf8'));
layoutDocument(doc);
const routes = routeEdges(doc);
const face = (n: any, p: {x:number;y:number}) => {
  const d = [['N', Math.abs(p.y - n.y)], ['S', Math.abs(p.y - (n.y+n.height))],
             ['W', Math.abs(p.x - n.x)], ['E', Math.abs(p.x - (n.x+n.width))]] as [string,number][];
  d.sort((a,b)=>a[1]-b[1]); return d[0][0];
};
const entries = new Map<string,string[]>(), exits = new Map<string,string[]>();
routes.forEach((r,key)=>{
  const e = doc.edges[parseInt(key.split(':')[0],10)];
  const wp = r.waypoints; if(!wp||wp.length<2) return;
  const s=wp[0], t=wp[wp.length-1];
  const kx=(id:string,p:any)=>`${id}@${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  exits.set(kx(e.from,s), [...(exits.get(kx(e.from,s))??[]), `${e.from}->${e.to} (exit ${face(doc.nodes.get(e.from),s)})`]);
  entries.set(kx(e.to,t), [...(entries.get(kx(e.to,t))??[]), `${e.from}->${e.to} (entry ${face(doc.nodes.get(e.to),t)})`]);
});
let n=0;
for (const m of [entries, exits]) for (const [k,v] of m) if (v.length>1) { n++; console.log(`COLLIDE ${k}\n   ${v.join('\n   ')}`); }
console.log(`${fixture}: same-role port collisions = ${n}`);
