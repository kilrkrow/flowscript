/**
 * Every editor page shows its version at the bottom right, and the label
 * matches the version in package.json.
 */

import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..');
const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version as string;
const PAGES = ['editor/index.html', 'docs/editor.html', 'server/ui/editor.html', 'docs/generate/editor.html'];

describe('editor version label', () => {
  for (const page of PAGES) {
    it(`${page} shows v${version} at the bottom right`, () => {
      const html = readFileSync(join(ROOT, page), 'utf8');
      const labels = [...html.matchAll(/<div class="app-version"[^>]*>([^<]*)<\/div>/g)].map(m => m[1].trim());
      expect(labels).toEqual([`v${version}`]);
    });
  }
});
