/**
 * Render all pre-canned diagrams from the live editor dropdown.
 * Source of truth: editor/index.html EXAMPLES + <select id="examples"> options.
 *
 * Usage: bun taste/scripts/render-editor-samples.mjs
 * Output: taste/editor-samples/{source,svg,png,png-dark,index.html,meta.json}
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { parse } from '../../src/parser/parser.ts';
import { layoutDocument } from '../../src/layout/dagre-layout.ts';
import { routeEdges } from '../../src/layout/router.ts';
import { renderSVG } from '../../src/render/svg.ts';
import { cleanTheme } from '../../src/themes/clean.ts';
import { cleanDarkTheme } from '../../src/themes/clean-dark.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const html = readFileSync(join(ROOT, 'editor/index.html'), 'utf8');

const selectBlock = html.match(/<select id="examples">([\s\S]*?)<\/select>/)[1];
const keys = [...selectBlock.matchAll(/option value="([^"]+)"/g)]
  .map((m) => m[1])
  .filter((k) => k);

const exStart = html.indexOf('const EXAMPLES = {');
let i = exStart + 'const EXAMPLES = '.length;
let depth = 0;
let start = -1;
for (; i < html.length; i++) {
  if (html[i] === '{') {
    if (depth === 0) start = i;
    depth++;
  } else if (html[i] === '}') {
    depth--;
    if (depth === 0) {
      i++;
      break;
    }
  }
}
const EXAMPLES = new Function(`return ${html.slice(start, i)}`)();

const outDir = join(ROOT, 'taste/editor-samples');
for (const sub of ['source', 'svg', 'png', 'png-dark']) {
  mkdirSync(join(outDir, sub), { recursive: true });
}

let Resvg = null;
try {
  Resvg = (await import('@resvg/resvg-js')).Resvg;
} catch {
  console.warn('No @resvg/resvg-js — SVG only');
}

function render(source, theme) {
  const doc = parse(source);
  layoutDocument(doc);
  const routes = routeEdges(doc);
  return renderSVG(doc, routes, { theme });
}

let head = '';
try {
  head = execSync('git rev-parse --short HEAD', { cwd: ROOT, encoding: 'utf8' }).trim();
} catch {
  /* ignore */
}

const meta = {
  generatedAt: new Date().toISOString(),
  head,
  source: 'editor/index.html dropdown + EXAMPLES',
  examples: [],
};

for (const key of keys) {
  const source = EXAMPLES[key];
  if (!source) {
    console.warn('missing EXAMPLES entry:', key);
    continue;
  }
  writeFileSync(join(outDir, 'source', `${key}.flow`), source);

  const svgLight = render(source, cleanTheme);
  const svgDark = render(source, cleanDarkTheme);
  writeFileSync(join(outDir, 'svg', `${key}.svg`), svgLight);
  writeFileSync(join(outDir, 'svg', `${key}-dark.svg`), svgDark);

  if (Resvg) {
    const light = new Resvg(svgLight, {
      background: 'white',
      fitTo: { mode: 'width', value: 1000 },
    });
    writeFileSync(join(outDir, 'png', `${key}.png`), light.render().asPng());
    const dark = new Resvg(svgDark, {
      background: '#1a1a1e',
      fitTo: { mode: 'width', value: 1000 },
    });
    writeFileSync(join(outDir, 'png-dark', `${key}.png`), dark.render().asPng());
  }

  const title = (source.match(/^title:\s*(.+)$/m) || [])[1] || key;
  meta.examples.push({ key, title });
  console.log('rendered', key, '—', title);
}

const orphan = Object.keys(EXAMPLES).filter((k) => !keys.includes(k));
meta.orphansInExamplesObject = orphan;

writeFileSync(join(outDir, 'meta.json'), JSON.stringify(meta, null, 2));

const cards = keys
  .map(
    (k) => `
<div class="card" id="${k}">
  <h2>${k}</h2>
  <div class="pair">
    <figure><figcaption>Light (clean)</figcaption><img src="png/${k}.png" alt="${k} light"/></figure>
    <figure><figcaption>Dark (clean-dark)</figcaption><img src="png-dark/${k}.png" alt="${k} dark"/></figure>
  </div>
</div>`,
  )
  .join('');

writeFileSync(
  join(outDir, 'index.html'),
  `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/><title>Live editor samples</title>
<style>
body{font-family:system-ui,sans-serif;margin:1.5rem;background:#f4f4f5;color:#222}
h1{font-size:1.2rem} .meta{color:#666;font-size:.9rem;line-height:1.45}
.card{background:#fff;border:1px solid #ddd;border-radius:10px;padding:1rem;margin:1.25rem 0}
.card h2{font-size:1rem;margin:0 0 .5rem}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:1rem}
img{width:100%;height:auto;border:1px solid #eee;border-radius:6px}
figcaption{font-weight:600;margin-bottom:.35rem;font-size:.85rem}
@media(max-width:900px){.pair{grid-template-columns:1fr}}
</style></head><body>
<h1>Live editor pre-canned diagrams</h1>
<p class="meta">head ${head} · ${meta.generatedAt}<br/>
Source: editor/index.html examples dropdown (same list as server/docs editor).<br/>
Also defined in EXAMPLES but <b>not</b> in the menu: ${orphan.join(', ') || 'none'}</p>
${cards}
</body></html>
`,
);

console.log('Wrote', outDir);
console.log('Dropdown:', keys.join(', '));
console.log('Orphans (not in menu):', orphan.join(', ') || 'none');
