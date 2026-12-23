/**
 * SVG Renderer — takes a positioned FlowDocument and produces a complete SVG.
 * 
 * Uses the virtual SVG tree for construction, then serializes to string.
 * Every element gets fs-* classes and data-* attributes for animation readiness.
 */

import { el, serializeToSVG, type SvgElement } from './svg-tree.js';
import { renderNode } from './shapes/index.js';
import type { FlowDocument, FlowEdge } from '../parser/ast.js';
import type { Theme } from '../themes/clean.js';
import type { RouteResult } from '../layout/router.js';
import { edgeId } from '../layout/router.js';
import { getDirective } from '../parser/ast.js';

export interface WatermarkConfig {
  lines:    string[];   // one or two lines of text
  url?:     string;     // if set, text is wrapped in an <a> pointing here
  opacity?: number;     // default 0.35
}

export type TitlePosition = 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-right' | 'none';
export const TITLE_POSITIONS: TitlePosition[] = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-right', 'none'];

export interface RenderOptions {
  theme:      Theme;
  padding?:   number;
  watermark?: WatermarkConfig;
  /** Where the frontmatter title block goes. Overrides `@title-position`; default top-left. */
  titlePosition?: TitlePosition;
}

/**
 * Render a positioned FlowDocument to an SVG string.
 */
const WATERMARK_LINE_HEIGHT = 16;
const WATERMARK_FONT_SIZE   = 11;
const WATERMARK_GAP         = 12; // space between diagram bottom and watermark

export function renderSVG(doc: FlowDocument, routes: Map<string, RouteResult>, options: RenderOptions): string {
  const { theme, padding = 40, watermark } = options;

  // Calculate viewBox from node positions AND route waypoints so that
  // outer-channel paths (which extend beyond node bounding boxes) are
  // not clipped.
  const bounds = calculateBounds(doc, routes, padding);

  // Title block from the frontmatter (title, subtitle, author), above or
  // below the diagram. It widens the canvas when it is wider than the diagram.
  const title = renderTitle(doc, theme, bounds, padding, resolveTitlePosition(doc, options.titlePosition));

  // Reserve space below the diagram for the watermark if present.
  const wmHeight = watermark
    ? WATERMARK_GAP + watermark.lines.length * WATERMARK_LINE_HEIGHT
    : 0;

  const width  = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY + wmHeight;

  // Build the SVG tree
  const bgRect = theme.background && theme.background !== '#ffffff' && theme.background !== 'transparent'
    ? el('rect', { x: bounds.minX, y: bounds.minY, width, height, fill: theme.background })
    : el('g', {});

  const root = el('svg', {
    xmlns: 'http://www.w3.org/2000/svg',
    viewBox: `${bounds.minX} ${bounds.minY} ${width} ${height}`,
    width,
    height,
    class: 'fs-diagram',
  },
    renderDefs(theme),
    bgRect,
    renderLanes(doc, theme),
    renderGroups(doc, theme, routes),
    renderEdges(doc, routes, theme),
    renderNodes(doc, theme),
    ...(title ? [title] : []),
    watermark ? renderWatermark(watermark, bounds) : el('g', {}),
  );

  return serializeToSVG(root);
}

const TITLE_SIZE    = 20;
const SUBTITLE_SIZE = 13;
const META_SIZE     = 11;
const TITLE_GAP     = 6;   // between title lines
const TITLE_MARGIN  = 24;  // between the title block and the diagram

function resolveTitlePosition(doc: FlowDocument, option?: TitlePosition): TitlePosition {
  const value = (option ?? getDirective(doc, 'title-position', 'top-left')).toLowerCase().trim();
  return (TITLE_POSITIONS as string[]).includes(value) ? value as TitlePosition : 'top-left';
}

/** x of the main vertical line: the start shape in a TB/BT flow without lanes. */
function spineX(doc: FlowDocument): number | undefined {
  const dir = getDirective(doc, 'direction', 'TB').toUpperCase();
  if (doc.lanes.length > 0 || (dir !== 'TB' && dir !== 'BT')) return undefined;
  const nodes = [...doc.nodes.values()];
  const start = nodes.find(n => n.shape === 'start') ?? nodes[0];
  return start?.x;
}

/**
 * Text width estimate for a sans-serif face like Inter, per character class
 * (capitals and W/M wide, i/l/punctuation narrow), with a little slack so a
 * title never clips. Errs wide rather than narrow.
 */
function textWidth(text: string, size: number, weight: number): number {
  let em = 0;
  for (const ch of text) {
    if (' ilI.,:;|!\'`'.includes(ch)) em += 0.3;
    else if ('mwMW@'.includes(ch)) em += 0.9;
    else if (ch >= 'A' && ch <= 'Z') em += 0.7;
    else if (ch >= '0' && ch <= '9') em += 0.6;
    else em += 0.56;
  }
  return em * size * (weight >= 600 ? 1.05 : 1) * 1.04;
}

/**
 * Draw the frontmatter title, subtitle and author as a block in one corner
 * (or top center). Grows `bounds` in place to make room, so call it before
 * the canvas size is computed.
 */
function renderTitle(
  doc: FlowDocument, theme: Theme, bounds: ReturnType<typeof calculateBounds>,
  padding: number, position: TitlePosition,
): SvgElement | null {
  const meta = doc.meta ?? {};
  const lines: { text: string; size: number; weight: number; color: string; cls: string }[] = [];
  const family = theme.node.font.family;
  if (meta.title?.trim()) {
    lines.push({ text: meta.title.trim(), size: TITLE_SIZE, weight: 700, color: theme.node.font.color, cls: 'fs-title' });
  }
  if (meta.subtitle?.trim()) {
    lines.push({ text: meta.subtitle.trim(), size: SUBTITLE_SIZE, weight: 500, color: theme.edge.labelFont.color, cls: 'fs-subtitle' });
  }
  if (meta.author?.trim()) {
    lines.push({ text: meta.author.trim(), size: META_SIZE, weight: 400, color: theme.edge.labelFont.color, cls: 'fs-author' });
  }
  if (position === 'none' || lines.length === 0) return null;

  const blockHeight = lines.reduce((h, l) => h + l.size, 0) + TITLE_GAP * (lines.length - 1);
  const blockWidth = Math.max(...lines.map(l => textWidth(l.text, l.size, l.weight)));
  const [vert, horiz] = position === 'top-center' ? ['top', 'center'] : position.split('-');

  // Make room: a band above or below the diagram, and width if needed.
  const inner = bounds.maxX - bounds.minX - 2 * padding;
  const extra = Math.max(0, blockWidth - inner);
  if (horiz === 'left') bounds.maxX += extra;
  else if (horiz === 'right') bounds.minX -= extra;
  let y: number;
  if (vert === 'top') {
    bounds.minY -= blockHeight + TITLE_MARGIN;
    y = bounds.minY + padding;
  } else {
    y = bounds.maxY - padding + TITLE_MARGIN;
    bounds.maxY += blockHeight + TITLE_MARGIN;
  }

  // Left and right align to the page edge. Center lines up with the
  // diagram's main line (the start shape's column in a top-down flow without
  // lanes), so it looks centered even when a branch sticks out to one side,
  // and the canvas grows on whichever side the title needs.
  let x = horiz === 'left' ? bounds.minX + padding
    : horiz === 'right' ? bounds.maxX - padding
    : spineX(doc) ?? (bounds.minX + bounds.maxX) / 2;
  if (horiz === 'center') {
    bounds.minX = Math.min(bounds.minX, x - blockWidth / 2 - padding);
    bounds.maxX = Math.max(bounds.maxX, x + blockWidth / 2 + padding);
  }
  const anchor = horiz === 'left' ? 'start' : horiz === 'right' ? 'end' : 'middle';

  const texts: SvgElement[] = [];
  for (const l of lines) {
    texts.push(el('text', {
      x, y,
      'text-anchor': anchor,
      'dominant-baseline': 'hanging',
      'font-family': family,
      'font-size': l.size,
      'font-weight': l.weight,
      fill: l.color,
      class: l.cls,
    }, l.text));
    y += l.size + TITLE_GAP;
  }
  return el('g', { class: 'fs-title-block', 'data-position': position }, ...texts);
}

function renderWatermark(wm: WatermarkConfig, bounds: ReturnType<typeof calculateBounds>): SvgElement {
  const opacity  = wm.opacity ?? 0.35;
  const cx       = (bounds.minX + bounds.maxX) / 2;
  const baseY    = bounds.maxY + WATERMARK_GAP;

  const textEls = wm.lines.map((line, i) =>
    el('text', {
      x: cx,
      y: baseY + i * WATERMARK_LINE_HEIGHT,
      'text-anchor':      'middle',
      'dominant-baseline': 'hanging',
      'font-family':      'system-ui, sans-serif',
      'font-size':        WATERMARK_FONT_SIZE,
      fill:               '#888',
    }, line),
  );

  const group = el('g', {
    class:   'fs-watermark',
    opacity,
    ...(wm.url ? { cursor: 'pointer' } : {}),
  }, ...textEls);

  if (wm.url) {
    return el('a', {
      href:   wm.url,
      target: '_blank',
      rel:    'noopener noreferrer',
    }, group);
  }

  return group;
}

function renderDefs(theme: Theme): SvgElement {
  // Emit one arrow marker per stroke colour the renderer will use.
  // Browsers do not inherit `currentColor` reliably across <marker> in all
  // engines, so we register a dedicated marker per semantic stroke and the
  // edge picks the matching `marker-end` URL.
  const arrowSize = theme.edge.arrowSize;
  const markerPath = `M0,0 L${arrowSize},${arrowSize * 0.4} L0,${arrowSize * 0.8} Z`;
  const markers: SvgElement[] = [];
  const seenColors = new Set<string>();
  function pushMarker(id: string, color: string) {
    if (seenColors.has(`${id}|${color}`)) return;
    seenColors.add(`${id}|${color}`);
    markers.push(el('marker', {
      id,
      markerWidth: arrowSize,
      markerHeight: arrowSize * 0.8,
      refX: arrowSize - 1,
      refY: arrowSize * 0.4,
      orient: 'auto',
    },
      el('path', { d: markerPath, fill: color, class: 'fs-arrow-head' }),
    ));
  }
  pushMarker('fs-arrow', theme.edge.stroke);
  const semStrokes = theme.edge.semanticStrokes ?? {};
  for (const cls of ['fs-edge-yes', 'fs-edge-no', 'fs-edge-retry'] as const) {
    const color = semStrokes[cls] ?? theme.edge.stroke;
    pushMarker(`fs-arrow-${classSuffix(cls)}`, color);
  }
  return el('defs', {},
    ...markers,
    // Drop shadow filter
    el('filter', {
      id: 'fs-shadow',
      x: '-4%', y: '-4%',
      width: '108%', height: '112%',
    },
      el('feDropShadow', {
        dx: 0, dy: 2, stdDeviation: 3,
        'flood-color': '#00000018',
      }),
    ),
  );
}

/** Strip `fs-edge-` prefix to produce the marker-id suffix. */
function classSuffix(cls: 'fs-edge-yes' | 'fs-edge-no' | 'fs-edge-retry'): string {
  return cls.replace('fs-edge-', '');
}

function renderLanes(doc: FlowDocument, theme: Theme): SvgElement {
  if (doc.lanes.length === 0) return el('g', {});

  const laneEls: (SvgElement | string)[] = [];
  const headerWidth = theme.lane.headerWidth;
  const font = theme.lane.labelFont;
  const labelColors = theme.lane.labelColors ?? ['#334155', '#854d0e', '#166534', '#5b21b6', '#9f1239'];

  // Compute overall Y extent from lane geometry
  let topY = Infinity, bottomY = -Infinity;
  for (const lane of doc.lanes) {
    if (lane.y === undefined || lane.height === undefined) continue;
    const lTop = lane.y - lane.height / 2;
    const lBot = lane.y + lane.height / 2;
    if (lTop < topY) topY = lTop;
    if (lBot > bottomY) bottomY = lBot;
  }
  if (topY === Infinity) return el('g', {});

  const totalHeight = bottomY - topY;

  for (let i = 0; i < doc.lanes.length; i++) {
    const lane = doc.lanes[i];
    if (lane.x === undefined || lane.y === undefined) continue;

    const lw = lane.width ?? 260;
    const lh = totalHeight; // all lanes same height
    const lx = lane.x - lw / 2;
    const ly = topY;

    const colorIdx = i % theme.lane.fills.length;
    const fill = lane.style?.fill ?? theme.lane.fills[colorIdx];
    const stroke = lane.style?.stroke ?? theme.lane.strokes[colorIdx];
    const headerFill = theme.lane.headerFills[colorIdx];
    const labelColor = labelColors[colorIdx % labelColors.length];

    // Lane background
    laneEls.push(el('rect', {
      x: lx - headerWidth, y: ly, width: lw + headerWidth, height: lh,
      rx: 6, fill, stroke, 'stroke-width': 1,
      class: 'fs-lane-bg',
    }));

    // Lane header (left strip)
    laneEls.push(el('rect', {
      x: lx - headerWidth, y: ly, width: headerWidth, height: lh,
      rx: 6, fill: headerFill, stroke: 'none',
      class: 'fs-lane-header',
    }));
    // Cover right corners of header
    laneEls.push(el('rect', {
      x: lx - headerWidth + headerWidth - 6, y: ly, width: 6, height: lh,
      fill: headerFill, stroke: 'none',
    }));

    // Lane label — rotated 90° in the header strip
    const labelCx = lx - headerWidth / 2;
    const labelCy = ly + lh / 2;
    laneEls.push(el('text', {
      x: labelCx, y: labelCy,
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
      'font-family': font.family,
      'font-size': font.size,
      'font-weight': font.weight,
      'letter-spacing': '1',
      fill: labelColor,
      transform: `rotate(-90, ${labelCx}, ${labelCy})`,
      class: 'fs-lane-label',
    }, lane.label));

    // Divider line (right edge of this lane) — skip for last lane
    if (i < doc.lanes.length - 1) {
      const divX = lx + lw + 4; // midpoint of LANE_GAP (8px gap / 2)
      laneEls.push(el('line', {
        x1: divX, y1: ly + 4,
        x2: divX, y2: ly + lh - 4,
        stroke: theme.lane.dividerStroke,
        'stroke-width': 1,
        'stroke-dasharray': theme.lane.dividerDash,
        class: 'fs-lane-divider',
      }));
    }
  }

  return el('g', { class: 'fs-lanes', 'data-lane-count': doc.lanes.length }, ...laneEls);
}

/**
 * Where to put a group's title in its header strip (issue #71): centered,
 * else left or right aligned, else just beside the edge that crosses the
 * strip, so no arrow runs through the title. When the title only fits beside
 * the edge by widening the box, `grow` says by how much on which side.
 */
function groupLabelSpot(
  label: string, size: number, gx: number, gy: number, gw: number, headerHeight: number,
  routes: Map<string, RouteResult>,
): { x: number; anchor: 'start' | 'middle' | 'end'; growLeft: number; growRight: number } {
  // Bold, letter-spacing 1: about 0.62em plus 1px per character.
  const w = label.length * (size * 0.62 + 1);
  const crossings: number[] = [];
  for (const [, r] of routes) {
    const pts = r.waypoints ?? [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (a.x !== b.x) continue;
      const y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
      if (y1 > gy && y0 < gy + headerHeight && a.x > gx && a.x < gx + gw) crossings.push(a.x);
    }
  }
  const pad = 14, gap = 10;
  const clearOf = (x0: number, x1: number) => crossings.every(cx => cx < x0 - gap || cx > x1 + gap);
  const mid = gx + gw / 2;
  if (clearOf(mid - w / 2, mid + w / 2)) return { x: mid, anchor: 'middle', growLeft: 0, growRight: 0 };
  if (clearOf(gx + pad, gx + pad + w)) return { x: gx + pad, anchor: 'start', growLeft: 0, growRight: 0 };
  if (clearOf(gx + gw - pad - w, gx + gw - pad)) return { x: gx + gw - pad, anchor: 'end', growLeft: 0, growRight: 0 };
  // Beside the leftmost or rightmost crossing, on the roomier side, widening if needed.
  const lo = Math.min(...crossings), hi = Math.max(...crossings);
  const roomLeft = lo - gx, roomRight = gx + gw - hi;
  if (roomLeft >= roomRight) {
    const x = lo - gap;
    return { x, anchor: 'end', growLeft: Math.max(0, gx + pad - (x - w)), growRight: 0 };
  }
  const x = hi + gap;
  return { x, anchor: 'start', growLeft: 0, growRight: Math.max(0, x + w - (gx + gw - pad)) };
}

function renderGroups(doc: FlowDocument, theme: Theme, routes: Map<string, RouteResult>): SvgElement {
  if (doc.groups.length === 0) return el('g', {});

  const groupEls = doc.groups.map((group, index) => {
    if (group.x === undefined || group.y === undefined) return el('g', {});

    let gx = group.x - (group.width ?? 200) / 2;
    const gy = group.y - (group.height ?? 300) / 2;
    let gw = group.width ?? 200;
    const gh = group.height ?? 300;
    const headerHeight = 32;
    const spot = groupLabelSpot(group.label, theme.group.labelFont.size, gx, gy, gw, headerHeight, routes);
    gx -= spot.growLeft;
    gw += spot.growLeft + spot.growRight;

    const colorIdx = index % theme.group.fills.length;
    const fill = group.style?.fill ?? theme.group.fills[colorIdx];
    const stroke = group.style?.stroke ?? theme.group.strokes[colorIdx];
    const headerFill = theme.group.headerFills[colorIdx];
    const font = theme.group.labelFont;
    // Cycle through a set of group label colors
    const labelColors = theme.group.labelColors ?? ['#1e40af', '#166534', '#5b21b6', '#92400e'];
    const labelColor = labelColors[colorIdx % labelColors.length];

    return el('g', {
      class: 'fs-group',
      'data-group-id': group.id,
    },
      // Background
      el('rect', {
        x: gx, y: gy, width: gw, height: gh,
        rx: 8, fill, stroke, 'stroke-width': 1.2,
      }),
      // Header
      el('rect', {
        x: gx, y: gy, width: gw, height: headerHeight,
        rx: 8, fill: headerFill, stroke: 'none',
      }),
      // Header bottom cover (to make the header meet the body cleanly)
      el('rect', {
        x: gx, y: gy + headerHeight - 8, width: gw, height: 8,
        fill: headerFill, stroke: 'none',
      }),
      // Label: centered unless an edge runs through the title strip there.
      el('text', {
        x: spot.x,
        'text-anchor': spot.anchor,
        y: gy + headerHeight / 2 + 2,
        'dominant-baseline': 'central',
        'font-family': font.family,
        'font-size': font.size,
        'font-weight': font.weight,
        'text-transform': 'uppercase',
        'letter-spacing': '1',
        fill: labelColor,
        class: 'fs-group-label',
      }, group.label),
    );
  });

  return el('g', { class: 'fs-groups' }, ...groupEls);
}

function renderEdges(doc: FlowDocument, routes: Map<string, RouteResult>, theme: Theme): SvgElement {
  const edgeEls = doc.edges.map((edge, i) => {
    const key = edgeId(i, edge);
    const route = routes.get(key);
    if (!route) return el('g', {});

    // Dashed for explicit retry edges (`~>`) or legacy magic labels
    // (`try again`, `resend`). The `retry` flag is set in the parser.
    const isDashed = edge.retry === true
      || edge.label === 'try again' || edge.label === 'resend';

    // Semantic class hint based on the condition / retry flag. Lets
    // theme overrides target yes/no/retry edges with CSS.
    const cond = (edge.condition ?? '').toLowerCase();
    const semanticClass =
      cond === 'no'  || cond === 'false'     ? 'fs-edge-no'
      : cond === 'yes' || cond === 'true'      ? 'fs-edge-yes'
      : isDashed                               ? 'fs-edge-retry'
      : '';

    // Theme color override for the path stroke when a semantic class
    // applies and the user hasn't set an explicit edge style.
    const semanticStroke =
      edge.style?.stroke ?? theme.edge.semanticStrokes?.[semanticClass] ?? theme.edge.stroke;

    const edgeGroup: (SvgElement | string)[] = [];

    // Path — pick a marker whose fill matches the chosen stroke so the
    // arrowhead colour stays in sync with the edge body. Custom per-edge
    // strokes still use the default marker (no per-stroke marker can be
    // synthesised at parse time); semantic classes get a dedicated marker.
    const markerId =
      edge.style?.stroke
        ? 'fs-arrow'
        : semanticClass === 'fs-edge-yes'   ? 'fs-arrow-yes'
        : semanticClass === 'fs-edge-no'    ? 'fs-arrow-no'
        : semanticClass === 'fs-edge-retry' ? 'fs-arrow-retry'
        : 'fs-arrow';
    edgeGroup.push(el('path', {
      d: route.pathData,
      fill: 'none',
      stroke: semanticStroke,
      'stroke-width': theme.edge.strokeWidth,
      ...(route.noArrow ? {} : { 'marker-end': `url(#${markerId})` }),
      class: ['fs-edge-path', semanticClass].filter(Boolean).join(' '),
      ...(isDashed ? { 'stroke-dasharray': '6,3' } : {}),
    }));

    // Edge label
    const labelText = edge.label ?? edge.condition;
    if (labelText) {
      const lx = route.labelPosition.x;
      const ly = route.labelPosition.y;

      // Background rect for label readability — use theme background so it
      // blends into both light and dark diagram backgrounds.
      const lblWidth = labelText.length * 7.5 + 12;
      edgeGroup.push(el('rect', {
        x: lx - lblWidth / 2, y: ly - 10,
        width: lblWidth, height: 20,
        rx: 4, fill: theme.background, stroke: 'none', opacity: 1,
      }));
      edgeGroup.push(el('text', {
        x: lx, y: ly,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        'font-family': theme.edge.labelFont.family,
        'font-size': theme.edge.labelFont.size,
        'font-weight': edge.condition ? 600 : theme.edge.labelFont.weight,
        fill: edge.condition ? theme.shapes.decision.textColor ?? theme.edge.labelFont.color : theme.edge.labelFont.color,
        'font-style': !edge.condition && edge.label ? 'italic' : 'normal',
        class: 'fs-edge-label',
      }, labelText));
    }

    return el('g', {
      class: 'fs-edge',
      'data-from': edge.from,
      'data-to': edge.to,
    }, ...edgeGroup);
  });

  return el('g', { class: 'fs-edges' }, ...edgeEls);
}

function renderNodes(doc: FlowDocument, theme: Theme): SvgElement {
  const nodeEls: SvgElement[] = [];
  for (const [_, node] of doc.nodes) {
    nodeEls.push(renderNode(node, theme));
  }
  return el('g', { class: 'fs-nodes' }, ...nodeEls);
}

// --- Bounds calculation ---

function calculateBounds(doc: FlowDocument, routes: Map<string, RouteResult>, padding: number) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

  // Include route waypoints so outer-channel paths don't get clipped.
  for (const [, route] of routes) {
    for (const wp of route.waypoints ?? []) {
      minX = Math.min(minX, wp.x);
      minY = Math.min(minY, wp.y);
      maxX = Math.max(maxX, wp.x);
      maxY = Math.max(maxY, wp.y);
    }
  }

  // Include edge labels (same box the renderer paints behind the text).
  doc.edges.forEach((edge, i) => {
    const text = edge.label ?? edge.condition;
    const pos = routes.get(edgeId(i, edge))?.labelPosition;
    if (!text || !pos) return;
    const hw = (text.length * 7.5 + 12) / 2;
    minX = Math.min(minX, pos.x - hw);
    maxX = Math.max(maxX, pos.x + hw);
    minY = Math.min(minY, pos.y - 10);
    maxY = Math.max(maxY, pos.y + 10);
  });

  for (const [_, node] of doc.nodes) {
    if (node.x === undefined || node.y === undefined) continue;
    const hw = (node.width ?? 180) / 2;
    const hh = (node.height ?? 44) / 2;
    minX = Math.min(minX, node.x - hw);
    minY = Math.min(minY, node.y - hh);
    maxX = Math.max(maxX, node.x + hw);
    maxY = Math.max(maxY, node.y + hh);
  }

  for (const group of doc.groups) {
    if (group.x === undefined || group.y === undefined) continue;
    const gw = (group.width ?? 200) / 2;
    const gh = (group.height ?? 300) / 2;
    minX = Math.min(minX, group.x - gw);
    minY = Math.min(minY, group.y - gh);
    maxX = Math.max(maxX, group.x + gw);
    maxY = Math.max(maxY, group.y + gh);
  }

  // Include lanes in bounds (they extend to the left with the header)
  for (const lane of doc.lanes) {
    if (lane.x === undefined || lane.y === undefined) continue;
    const lw = (lane.width ?? 260) / 2;
    const lh = (lane.height ?? 400) / 2;
    const headerW = 120; // matches theme.lane.headerWidth
    minX = Math.min(minX, lane.x - lw - headerW);
    minY = Math.min(minY, lane.y - lh);
    maxX = Math.max(maxX, lane.x + lw);
    maxY = Math.max(maxY, lane.y + lh);
  }

  if (minX === Infinity) {
    minX = 0; minY = 0; maxX = 400; maxY = 300;
  }

  return {
    minX: minX - padding,
    minY: minY - padding,
    maxX: maxX + padding,
    maxY: maxY + padding,
  };
}
