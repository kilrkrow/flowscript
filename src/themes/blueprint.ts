/**
 * "Blueprint" theme — pale blue line art on a navy background.
 * Yes/no branches keep soft green and red so decisions still read at a glance.
 */

import type { Theme } from './clean.js';

const BG = '#0d2a4a';
const LINE = '#9cc6f2';
const TEXT = '#e6f1ff';
const FONT = "'Inter', system-ui, sans-serif";
const shape = { fill: '#11365e', stroke: LINE, textColor: TEXT };

export const blueprintTheme: Theme = {
  name: 'blueprint',
  background: BG,
  node: {
    fill: '#11365e',
    stroke: LINE,
    strokeWidth: 1.3,
    borderRadius: 4,
    shadow: false,
    font: { family: FONT, size: 13, color: TEXT, weight: 500 },
  },
  edge: {
    stroke: LINE,
    strokeWidth: 1.5,
    arrowSize: 10,
    labelFont: { family: FONT, size: 11, color: '#b9d6f5', weight: 500 },
    semanticStrokes: { 'fs-edge-yes': '#86e0ad', 'fs-edge-no': '#ff9e9e', 'fs-edge-retry': '#c3b5ff' },
  },
  shapes: {
    start: shape, end: shape, process: shape, subprocess: shape, io: shape,
    data: shape, circle: shape, manual: shape, delay: shape,
    decision: { fill: '#11365e', stroke: LINE, textColor: '#ffe08a' },
    note:     { fill: '#163f6b', stroke: '#6f9fd1', textColor: TEXT },
  },
  group: {
    fills:       ['#103258'],
    strokes:     ['#4f86c0'],
    headerFills: ['#174172'],
    labelFont: { family: FONT, size: 12, color: TEXT, weight: 700 },
    labelColors: [TEXT],
  },
  lane: {
    fills:       ['#0f2f53', '#11365e'],
    strokes:     ['#3d6fa3', '#3d6fa3'],
    headerFills: ['#143c68', '#174172'],
    headerWidth: 120,
    dividerStroke: '#3d6fa3',
    dividerDash: '4,3',
    labelFont: { family: FONT, size: 12, color: TEXT, weight: 700 },
    labelColors: [TEXT],
  },
};
