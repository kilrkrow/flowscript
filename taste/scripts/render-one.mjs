/**
 * Render a single .flow file to SVG (and PNG if resvg is available).
 * Usage: bun taste/scripts/render-one.mjs <in.flow> <out.svg> [out.png]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from '../../src/parser/parser.ts';
import { layoutDocument } from '../../src/layout/dagre-layout.ts';
import { routeEdges } from '../../src/layout/router.ts';
import { renderSVG } from '../../src/render/svg.ts';
import { cleanTheme } from '../../src/themes/clean.ts';

const inFlow = process.argv[2];
const outSvg = process.argv[3];
const outPng = process.argv[4];

const source = readFileSync(inFlow, 'utf8');
const doc = parse(source);
layoutDocument(doc);
const routes = routeEdges(doc);
const svg = renderSVG(doc, routes, { theme: cleanTheme });
writeFileSync(outSvg, svg);

if (outPng) {
  try {
    const { Resvg } = await import('@resvg/resvg-js');
    const r = new Resvg(svg, {
      background: 'white',
      fitTo: { mode: 'width', value: 900 },
    });
    writeFileSync(outPng, r.render().asPng());
  } catch (e) {
    console.warn('PNG skip:', e.message);
  }
}
