/**
 * "Indigo" theme — line art in one color. White background, white shapes,
 * indigo outlines, arrows and text. Yes/no branches stay indigo too; retry
 * edges are still dashed.
 */

import type { Theme } from './clean.js';

const INK = '#3730a3';
const FONT = "'Inter', system-ui, sans-serif";
const shape = { fill: '#ffffff', stroke: INK, textColor: INK };

export const indigoTheme: Theme = {
  name: 'indigo',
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
    labelFont: { family: FONT, size: 11, color: INK, weight: 500 },
    semanticStrokes: { 'fs-edge-yes': INK, 'fs-edge-no': INK, 'fs-edge-retry': INK },
  },
  shapes: {
    start: shape, end: shape, decision: shape, process: shape, subprocess: shape,
    io: shape, data: shape, circle: shape, note: shape, manual: shape, delay: shape,
  },
  group: {
    fills:       ['#f7f7ff'],
    strokes:     ['#a5b4fc'],
    headerFills: ['#e0e7ff'],
    labelFont: { family: FONT, size: 12, color: INK, weight: 700 },
    labelColors: [INK],
  },
  lane: {
    fills:       ['#ffffff', '#f7f7ff'],
    strokes:     ['#c7d2fe', '#c7d2fe'],
    headerFills: ['#eef2ff', '#e0e7ff'],
    headerWidth: 120,
    dividerStroke: '#c7d2fe',
    dividerDash: '4,3',
    labelFont: { family: FONT, size: 12, color: INK, weight: 700 },
    labelColors: [INK],
  },
};
