/** Issue #30: the frontmatter title block is drawn on the diagram. */

import { describe, expect, it } from 'bun:test';
import { render, TITLE_POSITIONS } from '../src/index.js';
import { resolveTheme } from '../src/themes/index.js';

const SRC = `---
title: Order Fulfillment
subtitle: Groups keep related steps together
author: kilrkrow
version: 2
---

#start Begin
  Step
  #end Done`;

const viewBox = (svg: string) => svg.match(/viewBox="([^"]+)"/)![1].split(' ').map(Number);
const textOf = (svg: string, cls: string) => svg.match(new RegExp(`<text([^>]*)class="${cls}"[^>]*>([^<]*)<`));

describe('title block', () => {
  it('draws title, subtitle and author top left by default', () => {
    const svg = render(SRC);
    expect(svg).toContain('data-position="top-left"');
    expect(textOf(svg, 'fs-title')?.[2]).toBe('Order Fulfillment');
    expect(textOf(svg, 'fs-subtitle')?.[2]).toBe('Groups keep related steps together');
    expect(textOf(svg, 'fs-author')?.[2]).toBe('kilrkrow');
    expect(svg).not.toContain('>2<');                       // other keys stay metadata
    expect(textOf(svg, 'fs-title')?.[1]).toContain('text-anchor="start"');
  });

  it('adds no element when there is no title', () => {
    expect(render('#start A\n  #end B')).not.toContain('fs-title-block');
  });

  it('reserves space above the diagram so nothing overlaps the title', () => {
    const plain = viewBox(render('#start Begin\n  Step\n  #end Done'));
    const titled = viewBox(render(SRC));
    expect(titled[1]).toBeLessThan(plain[1]);
    expect(titled[3]).toBeGreaterThan(plain[3]);
  });

  it('honors @title-position, and the render option wins over it', () => {
    const src = SRC.replace('---\n\n', '---\n\n@title-position bottom-right\n');
    expect(render(src)).toContain('data-position="bottom-right"');
    expect(render(src, { titlePosition: 'top-center' })).toContain('data-position="top-center"');
    expect(render(src, { titlePosition: 'none' })).not.toContain('fs-title-block');
  });

  it('falls back to top left for an unknown position', () => {
    expect(render(SRC.replace('---\n\n', '---\n\n@title-position sideways\n'))).toContain('data-position="top-left"');
  });

  it('widens the canvas for a title wider than the diagram', () => {
    const long = SRC.replace('Order Fulfillment', 'A Very Long Title That Is Much Wider Than This Small Diagram');
    expect(viewBox(render(long))[2]).toBeGreaterThan(viewBox(render(SRC))[2]);
  });

  it('gives capitals more room than lowercase, so an all-caps title does not clip', () => {
    const lower = SRC.replace('Order Fulfillment', 'a very long title that is much wider than this small diagram');
    const upper = SRC.replace('Order Fulfillment', 'A VERY LONG TITLE THAT IS MUCH WIDER THAN THIS SMALL DIAGRAM');
    expect(viewBox(render(upper))[2]).toBeGreaterThan(viewBox(render(lower))[2]);
  });

  it('centers a top-center title on the main line, not the canvas, when a branch sticks out', () => {
    const src = `---\ntitle: Off Center\n---\n#start Begin\n  #decision Ok?\n    -> yes: Done\n    -> no: A Long Side Branch Step\n  Done`;
    const svg = render(src, { engine: 'v2', titlePosition: 'top-center' });
    const titleX = Number(textOf(svg, 'fs-title')![1].match(/x="([-\d.]+)"/)![1]);
    const startX = Number(svg.match(/data-shape="start"[\s\S]*?<text x="([-\d.]+)"/)![1]);
    expect(titleX).toBeCloseTo(startX, 0);
    const [minX, , w] = viewBox(svg);
    expect(titleX).not.toBeCloseTo(minX + w / 2, 0);
  });

  it('takes its colors from the theme', () => {
    const indigo = resolveTheme('indigo');
    const svg = render(SRC, { theme: indigo });
    expect(textOf(svg, 'fs-title')?.[1]).toContain(`fill="${indigo.node.font.color}"`);
  });

  it('every position renders', () => {
    for (const p of TITLE_POSITIONS) expect(render(SRC, { titlePosition: p })).toContain('<svg');
  });
});
