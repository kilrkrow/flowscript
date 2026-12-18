import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { hostedEditorHtml, hostedIndexHtml } from '../scripts/build-hosted.js';
import { SAMPLE_TEXT, exampleGraphFor } from '../web/examples.js';
import { PUBLIC_LIMIT, detect, exportZip, generate } from '../web/hosted.js';

const ROOT = join(import.meta.dir, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf-8');

describe('hosted generator copies', () => {
  it('docs/generate pages match server/ui (run bun scripts/build-hosted.ts)', () => {
    expect(read('docs/generate/index.html')).toBe(hostedIndexHtml(read('server/ui/index.html')));
    expect(read('docs/generate/editor.html')).toBe(hostedEditorHtml(read('server/ui/editor.html')));
  });

  it('the hosted page never writes the key to storage', () => {
    const html = read('server/ui/index.html');
    expect(html).toContain('type="password" id="keyInput"');
    const storageLines = html.split('\n').filter(l => /localStorage|sessionStorage|document\.cookie/.test(l));
    for (const line of storageLines) expect(line).not.toMatch(/keyInput|modelChoice|X-Model-Key/);
  });
});

describe('no-key demo', () => {
  it('every procedure in the sample has a prebuilt example graph', async () => {
    const found = await detect(SAMPLE_TEXT, null);
    const suggested = found.filter(s => s.suggested);
    expect(suggested.length).toBe(3);
    for (const seg of suggested) expect(exampleGraphFor(seg.text)).toBeDefined();
    expect(suggested.length).toBeLessThanOrEqual(PUBLIC_LIMIT);
  });

  it('renders the examples without a key and labels them as examples', async () => {
    const found = (await detect(SAMPLE_TEXT, null)).filter(s => s.suggested);
    const { results, source } = await generate(found.map(s => ({ id: s.id, title: s.title, text: s.text })), null);
    expect(source).toBe('example');
    for (const r of results) {
      expect(r.error).toBeUndefined();
      expect(r.svg).toContain('<svg');
    }
    const zip = exportZip(results.map(r => ({ title: r.title, flow: r.flow! })));
    expect(zip.size).toBeGreaterThan(100);
  });

  it('falls back to the text stub for other documents', async () => {
    const { results, source } = await generate([{ id: 's1', title: 'Mine', text: 'Open the gate\nCheck the pass' }], null);
    expect(source).toBe('stub');
    expect(results[0].svg).toContain('<svg');
  });

  it('caps a request at the public limit', async () => {
    const items = Array.from({ length: PUBLIC_LIMIT + 1 }, (_, i) => ({ id: `s${i}`, title: 'P', text: 'step one\nstep two' }));
    await expect(generate(items, null)).rejects.toThrow(/Too many procedures/);
  });
});
