/**
 * Live editor (docs/editor.html) save and export: every menu item is wired,
 * autosave and Open exist, and the zip writer the page uses makes a zip that
 * standard tools read.
 */

import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { zipStore } from '../src/index.js';

const html = readFileSync(join(import.meta.dir, '../docs/editor.html'), 'utf-8');
const script = html.match(/<script type="module">([\s\S]*?)<\/script>/)![1];

describe('live editor save and export', () => {
  const ids = ['copyFlowBtn', 'downloadFlowBtn', 'exportBtn', 'exportPng1Btn', 'exportPngBtn',
    'copyImageBtn', 'downloadAllBtn', 'openFlowBtn', 'openFlowInput'];

  it('has every Export menu item and the Open button, each wired up', () => {
    for (const id of ids) {
      expect(html).toContain(`id="${id}"`);
      expect(script).toContain(id);
    }
  });

  it('autosaves to this browser and restores on load', () => {
    expect(script).toContain("localStorage.setItem(AUTOSAVE_KEY");
    expect(script).toContain("localStorage.getItem(AUTOSAVE_KEY)");
  });

  it('asks before an example or an opened file replaces unsaved work', () => {
    expect(script.match(/confirm\(/g)?.length).toBe(2);
  });

  it('zipStore writes a zip that unzip can read', async () => {
    const enc = new TextEncoder();
    const zip = zipStore([
      { name: 'diagram.flow', data: enc.encode('#start A\n  #end B') },
      { name: 'diagram.svg', data: enc.encode('<svg/>') },
      { name: 'diagram@2x.png', data: new Uint8Array([137, 80, 78, 71]) },
    ]);
    const path = join(tmpdir(), `live-editor-export-${process.pid}.zip`);
    await Bun.write(path, zip);
    const out = Bun.spawnSync(['unzip', '-t', path]);
    expect(out.exitCode).toBe(0);
    const text = out.stdout.toString();
    for (const name of ['diagram.flow', 'diagram.svg', 'diagram@2x.png']) expect(text).toContain(name);
  });
});
