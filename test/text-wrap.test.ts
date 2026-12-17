/**
 * Balanced label wrapping (src/layout/text-wrap.ts) and its use when the
 * dagre layout sizes nodes.
 */

import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { wrapLabelBalanced } from '../src/layout/text-wrap.js';
import { parse } from '../src/parser/parser.js';
import { layoutDocument } from '../src/layout/dagre-layout.js';
import { render } from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

describe('wrapLabelBalanced', () => {
  it('leaves a label that fits on one line', () => {
    expect(wrapLabelBalanced('Notify immediate supervisor', 32)).toEqual(['Notify immediate supervisor']);
  });

  it('splits into even halves rather than a full line and a stub', () => {
    expect(wrapLabelBalanced('Report to Risk Management for deactivation & reissue', 32))
      .toEqual(['Report to Risk Management', 'for deactivation & reissue']);
  });

  it('can break after a slash inside a word', () => {
    expect(wrapLabelBalanced('Dial 2222 or 911 & notify Control/Operations Center', 32))
      .toEqual(['Dial 2222 or 911 & notify', 'Control/Operations Center']);
  });

  it('never starts a line with a standalone "/" or "&"', () => {
    const lines = wrapLabelBalanced('Coordinate with law enforcement / HR / Security Committee', 32);
    for (const l of lines) expect(/^[/&]/.test(l)).toBe(false);
    for (const l of lines) expect(l.length).toBeLessThanOrEqual(32);
  });

  it('keeps every word, in order', () => {
    const label = 'Complete Security/Loss Incident Report (within 5 days)';
    const lines = wrapLabelBalanced(label, 20);
    expect(lines.join(' ').replace(/\/ /g, '/')).toBe(label);
  });

  it('lets a single overlong word stand on its own line', () => {
    expect(wrapLabelBalanced('Supercalifragilisticexpialidocious now', 10))
      .toEqual(['Supercalifragilisticexpialidocious', 'now']);
  });
});

describe('dagre layout wraps long labels', () => {
  const src = readFileSync(join(__dirname, 'fixtures', 'security-sop.flow'), 'utf8');
  const doc = parse(src);
  layoutDocument(doc);
  const byLabel = (prefix: string) => [...doc.nodes.values()].find(n => n.label.startsWith(prefix))!;

  it('wraps long box labels and keeps the box narrow', () => {
    const dial = byLabel('Dial 2222');
    expect(dial.labelLines).toEqual(['Dial 2222 or 911 & notify', 'Control/Operations Center']);
    expect(dial.width!).toBeLessThan(260);
    expect(dial.height!).toBeGreaterThan(44);
  });

  it('wraps long decision labels inside the diamond', () => {
    const d = byLabel('Is it an active crime');
    expect(d.labelLines?.length).toBe(2);
    expect(d.width!).toBeLessThan(260);
  });

  it('leaves short labels on one line', () => {
    expect(byLabel('Notify immediate').labelLines).toBeUndefined();
  });

  it('renders the wrapped lines as tspans', () => {
    const svg = render(src);
    expect(svg).toContain('>Dial 2222 or 911 &amp; notify</tspan>');
    expect(svg).toContain('>Control/Operations Center</tspan>');
  });
});
