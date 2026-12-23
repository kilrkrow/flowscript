/**
 * "Mono" theme — black on white, no color and no shadows. Prints and
 * photocopies cleanly, for SOP binders and handouts.
 */

import type { Theme } from './clean.js';

const INK = '#1f1f1f';
const FONT = "'Inter', system-ui, sans-serif";
const shape = { fill: '#ffffff', stroke: INK, textColor: INK };

export const monoTheme: Theme = {
  name: 'mono',
  background: '#ffffff',
  node: {
    fill: '#ffffff',
    stroke: INK,
    strokeWidth: 1.4,
    borderRadius: 6,
    shadow: false,
    font: { family: FONT, size: 13, color: INK, weight: 500 },
  },
  edge: {
    stroke: INK,
    strokeWidth: 1.5,
    arrowSize: 10,
    labelFont: { family: FONT, size: 11, color: '#4a4a4a', weight: 500 },
    semanticStrokes: { 'fs-edge-yes': INK, 'fs-edge-no': INK, 'fs-edge-retry': INK },
  },
  shapes: {
    start:    { fill: '#f2f2f2', stroke: INK, textColor: INK },
    end:      { fill: '#f2f2f2', stroke: INK, textColor: INK },
    decision: shape, process: shape, subprocess: shape, io: shape, data: shape,
    circle: shape, note: { fill: '#fafafa', stroke: '#6b6b6b', textColor: INK },
    manual: shape, delay: shape,
  },
  group: {
    fills:       ['#fafafa'],
    strokes:     ['#9e9e9e'],
    headerFills: ['#ececec'],
    labelFont: { family: FONT, size: 12, color: INK, weight: 700 },
    labelColors: [INK],
  },
  lane: {
    fills:       ['#ffffff', '#f6f6f6'],
    strokes:     ['#bdbdbd', '#bdbdbd'],
    headerFills: ['#eeeeee', '#e4e4e4'],
    headerWidth: 120,
    dividerStroke: '#bdbdbd',
    dividerDash: '4,3',
    labelFont: { family: FONT, size: 12, color: INK, weight: 700 },
    labelColors: [INK],
  },
};
