/**
 * Shared silhouette geometry for non-rectangular shapes.
 *
 * The SVG renderer and the port router both import these helpers so
 * drawing and connection points cannot drift apart. Magic numbers for
 * the parallelogram skew and the trapezoid inset live only here.
 */

export const IO_SKEW = 15;
export const MANUAL_INSET = 12;

export interface Pt {
  x: number;
  y: number;
}

export type CardinalDir = 'N' | 'S' | 'E' | 'W';

/** Vertices of the `#io` parallelogram, clockwise from top-left. */
export function ioVertices(cx: number, cy: number, w: number, h: number): Pt[] {
  const hw = w / 2;
  const hh = h / 2;
  const skew = IO_SKEW;
  return [
    { x: cx - hw + skew, y: cy - hh },
    { x: cx + hw + skew, y: cy - hh },
    { x: cx + hw - skew, y: cy + hh },
    { x: cx - hw - skew, y: cy + hh },
  ];
}

/** Vertices of the `#manual` trapezoid (wider at the top), clockwise from top-left. */
export function manualVertices(cx: number, cy: number, w: number, h: number): Pt[] {
  const hw = w / 2;
  const hh = h / 2;
  const inset = MANUAL_INSET;
  return [
    { x: cx - hw, y: cy - hh },
    { x: cx + hw, y: cy - hh },
    { x: cx + hw - inset, y: cy + hh },
    { x: cx - hw + inset, y: cy + hh },
  ];
}

export function polygonPointsAttr(vertices: readonly Pt[]): string {
  return vertices.map((p) => `${p.x},${p.y}`).join(' ');
}

/**
 * Distance from a point to the closest point on a closed polygon's boundary.
 */
export function distanceToPolygon(point: Pt, vertices: readonly Pt[]): number {
  if (vertices.length < 2) {
    return Number.POSITIVE_INFINITY;
  }
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    const d = distanceToSegment(point, a, b);
    if (d < best) best = d;
  }
  return best;
}

export function distanceToSegment(point: Pt, a: Pt, b: Pt): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len2 = abx * abx + aby * aby;
  const t = len2 === 0
    ? 0
    : Math.max(0, Math.min(1, ((point.x - a.x) * abx + (point.y - a.y) * aby) / len2));
  return Math.hypot(point.x - (a.x + t * abx), point.y - (a.y + t * aby));
}

/**
 * Cardinal port on a polygon silhouette.
 *
 * N/S use the vertical line `x = axisValue` (typically `cx + offset`);
 * E/W use the horizontal line `y = axisValue` (typically `cy + offset`).
 * The hit farthest in the requested direction is the visible outer edge.
 * If the line misses the polygon, the point is clamped onto the nearest
 * point of the corresponding side so the port stays on the outline.
 */
export function cardinalPortOnPolygon(
  vertices: readonly Pt[],
  dir: CardinalDir,
  axisValue: number,
): Pt {
  const hits: Pt[] = [];
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    const hit = dir === 'N' || dir === 'S'
      ? intersectVertical(axisValue, a, b)
      : intersectHorizontal(axisValue, a, b);
    if (hit) hits.push(hit);
  }

  if (hits.length > 0) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const v of vertices) {
      if (v.x < minX) minX = v.x;
      if (v.x > maxX) maxX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.y > maxY) maxY = v.y;
    }
    // For N/S the top and bottom are horizontal, so a valid hit must
    // actually reach that face. A glancing vertex on the opposite face
    // (for example a large south offset that only clips the top-right
    // corner of a trapezoid) must fall through to clampToSide.
    const eps = 1e-6;
    switch (dir) {
      case 'N': {
        const best = hits.reduce((b, p) => (p.y < b.y ? p : b));
        if (Math.abs(best.y - minY) <= eps) return best;
        break;
      }
      case 'S': {
        const best = hits.reduce((b, p) => (p.y > b.y ? p : b));
        if (Math.abs(best.y - maxY) <= eps) return best;
        break;
      }
      case 'E':
        return hits.reduce((best, p) => (p.x > best.x ? p : best));
      case 'W':
        return hits.reduce((best, p) => (p.x < best.x ? p : best));
    }
  }

  return clampToSide(vertices, dir, axisValue);
}

function almostEqual(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-9;
}

function intersectVertical(x: number, a: Pt, b: Pt): Pt | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (almostEqual(dx, 0)) {
    // Vertical segment. Count it only if the line coincides.
    if (!almostEqual(a.x, x)) return null;
    // Return the midpoint so a later min/max-y pick still works via both ends.
    return { x, y: (a.y + b.y) / 2 };
  }
  const t = (x - a.x) / dx;
  if (t < -1e-9 || t > 1 + 1e-9) return null;
  const tt = Math.max(0, Math.min(1, t));
  return { x, y: a.y + tt * dy };
}

function intersectHorizontal(y: number, a: Pt, b: Pt): Pt | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (almostEqual(dy, 0)) {
    if (!almostEqual(a.y, y)) return null;
    return { x: (a.x + b.x) / 2, y };
  }
  const t = (y - a.y) / dy;
  if (t < -1e-9 || t > 1 + 1e-9) return null;
  const tt = Math.max(0, Math.min(1, t));
  return { x: a.x + tt * dx, y };
}

/**
 * When the offset line misses the silhouette (for example a large
 * south offset on the narrower base of a trapezoid), snap to the
 * closest point on the side that faces `dir`.
 */
function clampToSide(vertices: readonly Pt[], dir: CardinalDir, axisValue: number): Pt {
  // The facing side is the edge whose midpoint is farthest in `dir`
  // (bottom edge for S, right slant for E, etc.). Project the query
  // onto that edge so a large offset does not snap to a neighboring side.
  let bestA: Pt | null = null;
  let bestB: Pt | null = null;
  let bestScore = -Infinity;
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const score = dir === 'N' ? -my : dir === 'S' ? my : dir === 'E' ? mx : -mx;
    if (score > bestScore) {
      bestScore = score;
      bestA = a;
      bestB = b;
    }
  }
  if (!bestA || !bestB) return { x: axisValue, y: axisValue };
  const q = queryPoint(vertices, dir, axisValue);
  return closestPointOnSegment(q, bestA, bestB);
}

function queryPoint(vertices: readonly Pt[], dir: CardinalDir, axisValue: number): Pt {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const v of vertices) {
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.y > maxY) maxY = v.y;
  }
  switch (dir) {
    case 'N': return { x: axisValue, y: minY };
    case 'S': return { x: axisValue, y: maxY };
    case 'E': return { x: maxX, y: axisValue };
    case 'W': return { x: minX, y: axisValue };
  }
}

function closestPointOnSegment(point: Pt, a: Pt, b: Pt): Pt {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len2 = abx * abx + aby * aby;
  const t = len2 === 0
    ? 0
    : Math.max(0, Math.min(1, ((point.x - a.x) * abx + (point.y - a.y) * aby) / len2));
  return { x: a.x + t * abx, y: a.y + t * aby };
}
