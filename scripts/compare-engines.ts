/**
 * Render every fixture (or the ones named) with the classic and v2 layout
 * engines and write test/output/compare/<fixture>.html showing both side by
 * side, plus the two SVGs. Usage: bun scripts/compare-engines.ts [fixture…]
 */
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { render } from '../src/index.js';
import { cleanDarkTheme } from '../src/themes/clean-dark.js';

const dir = './test/output/compare';
mkdirSync(dir, { recursive: true });
const names = process.argv.slice(2).length
  ? process.argv.slice(2)
  : readdirSync('./test/fixtures').filter(f => f.endsWith('.flow')).map(f => f.replace(/\.flow$/, ''));

for (const name of names) {
  const src = readFileSync(`./test/fixtures/${name}.flow`, 'utf8');
  const out: Record<string, string> = {};
  for (const engine of ['classic', 'v2'] as const) {
    const t0 = performance.now();
    try {
      out[engine] = render(src, { engine, theme: cleanDarkTheme });
    } catch (e) {
      out[engine] = `<pre style="color:#f88">${String((e as Error).stack ?? e)}</pre>`;
    }
    writeFileSync(`${dir}/${name}.${engine}.svg`, out[engine]);
    console.log(`${name} ${engine}: ${Math.round(performance.now() - t0)}ms`);
  }
  writeFileSync(`${dir}/${name}.html`, `<!doctype html><html><body style="margin:0;background:#1a1b2e;color:#ccc;font:14px sans-serif">
<div style="display:flex;gap:24px;align-items:flex-start;padding:16px">
<div><h3>classic: ${name}</h3>${out.classic}</div>
<div><h3>v2: ${name}</h3>${out.v2}</div></div></body></html>`);
}
