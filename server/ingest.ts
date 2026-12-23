/**
 * Multi-procedure ingest. Heuristic split first; the caller may pass an LLM
 * locator when the heuristic is unsure. Generation is per segment, capped,
 * and one failure does not drop the rest.
 */

import { jsonToFlow, type JsonGraph } from '../src/compiler/json-to-flow.js';
import { segmentDocument, type Segment } from './segment.js';
import { zipSafeName, zipStore, type ZipFile } from './zip.js';
import { EXTRACT_CHAR_CAP, LOCATE_CHAR_CAP } from './prompts.js';

export const SEGMENT_CHAR_CAP = EXTRACT_CHAR_CAP;
const PREVIEW_CHARS = 180;

export interface DetectedSegment {
  id: string;
  title: string;
  chars: number;
  preview: string;
  /** Body sent back to /ingest/generate. Capped at SEGMENT_CHAR_CAP. */
  text: string;
  suggested: boolean;
  confidence: number;
  trimmed: boolean;
}

export interface LineRange {
  title: string;
  startLine: number;
  endLine: number;
}

export interface GeneratedProcedure {
  id: string;
  title: string;
  flow?: string;
  svg?: string;
  error?: string;
}

export type GraphExtractor = (text: string) => Promise<JsonGraph>;

/**
 * Procedures per request. Self-hosted: no limit (Infinity). Public site: 5.
 * MAX_SOPS_PER_REQUEST wins.
 */
export function sopLimit(): number {
  const raw = process.env.MAX_SOPS_PER_REQUEST;
  if (raw) {
    const n = parseInt(raw, 10);
    if (Number.isFinite(n) && n >= 1) return n;
  }
  return process.env.FLOW_PUBLIC === '1' ? 5 : Infinity;
}

/** The limit as JSON: a number, or null for no limit. */
export function sopLimitJson(): number | null {
  const n = sopLimit();
  return Number.isFinite(n) ? n : null;
}

export function detectFromText(text: string): DetectedSegment[] {
  return segmentsToDetected(text, segmentDocument(text));
}

/**
 * Split `text`. When the heuristic confidence is below 0.5 and `locate` is
 * given, ask it for line ranges and use those instead.
 */
export async function detectDocument(
  text: string,
  locate?: (text: string) => Promise<LineRange[]>,
): Promise<DetectedSegment[]> {
  const heuristic = detectFromText(text);
  const unsure = heuristic.length === 0 || heuristic.some(s => s.confidence < 0.5);
  if (!unsure || !locate || text.length > LOCATE_CHAR_CAP) return heuristic;
  try {
    const ranges = await locate(text);
    const located = rangesFromLines(text, ranges);
    if (located.length > 0) return segmentsToDetected(text, located);
  } catch {
    // The checklist can still show the heuristic.
  }
  return heuristic;
}

export function rangesFromLines(text: string, ranges: LineRange[]): Segment[] {
  const lines = splitKeep(text);
  const ordered = ranges
    .filter(r => r.title?.trim() && r.endLine >= r.startLine)
    .slice()
    .sort((a, b) => a.startLine - b.startLine);

  const segments: Segment[] = [];
  for (const range of ordered) {
    const startIdx = Math.max(0, range.startLine - 1);
    const endIdx = Math.min(lines.length, range.endLine);
    if (startIdx >= lines.length || endIdx <= startIdx) continue;
    const start = lines[startIdx].start;
    const end = lines[endIdx - 1].end;
    const title = range.title.trim();
    segments.push({
      id: `s${segments.length + 1}`,
      title,
      start,
      end,
      chars: end - start,
      confidence: 0.7,
      suggested: text.slice(start, end).trim().length >= 100 && !/^(table of contents|contents|revision history)$/i.test(title),
    });
  }
  return segments;
}

export async function generateProcedures(
  items: { id: string; title: string; text: string }[],
  extract: GraphExtractor,
  renderFlow: (flow: string) => string,
  limit = sopLimit(),
): Promise<GeneratedProcedure[]> {
  if (items.length > limit) {
    throw new Error(`Too many procedures (${items.length}). This server allows ${limit} per request.`);
  }
  return mapPool(items, 3, async (item) => {
    const title = item.title.replace(/\s+/g, ' ').trim() || 'Procedure';
    try {
      const body = item.text.slice(0, SEGMENT_CHAR_CAP);
      const graph = await extract(body);
      graph.title = title;
      const flow = jsonToFlow(graph);
      const svg = renderFlow(flow);
      return { id: item.id, title, flow, svg };
    } catch (err) {
      return {
        id: item.id,
        title,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  });
}

/** A diagram built from the lines themselves, used when no model is configured. */
export function stubGraph(title: string, text: string): JsonGraph {
  const labels = text
    .split(/\r?\n/)
    .map(s => s.trim().replace(/^#{1,3}\s+/, '').replace(/^\d+[\.\)]\s*/, ''))
    .filter(s => s && !/^(purpose|scope|procedure|responsibilities|definitions)$/i.test(s))
    .slice(0, 6)
    .map(s => s.slice(0, 60));
  const steps = labels.length > 0 ? labels : ['Do the work'];
  const nodes: JsonGraph['nodes'] = [
    { id: 'n1', label: 'Start', shape: 'start' },
    ...steps.map((label, i) => ({ id: `n${i + 2}`, label, shape: 'process' as const })),
    { id: `n${steps.length + 2}`, label: 'End', shape: 'end' },
  ];
  const edges = nodes.slice(1).map((node, i) => ({ from: nodes[i].id, to: node.id }));
  return { title, nodes, edges };
}

export function exportZip(
  procedures: { title: string; flow: string }[],
  renderFlow: (flow: string) => string,
): Uint8Array {
  const used = new Set<string>();
  const files: ZipFile[] = [];
  const encoder = new TextEncoder();
  for (const proc of procedures) {
    const title = proc.title?.trim() || 'Procedure';
    const flowName = uniqueName(zipSafeName(title, 'flow'), used);
    files.push({ name: flowName, data: encoder.encode(proc.flow) });
    try {
      const svg = renderFlow(proc.flow);
      files.push({ name: uniqueName(zipSafeName(title, 'svg'), used), data: encoder.encode(svg) });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      files.push({
        name: uniqueName(zipSafeName(title, 'error.txt'), used),
        data: encoder.encode(message),
      });
    }
  }
  return zipStore(files);
}

export async function mapPool<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

export function segmentsToDetected(text: string, segments: Segment[]): DetectedSegment[] {
  return segments.map(segment => {
    const slice = text.slice(segment.start, segment.end);
    const trimmed = slice.length > SEGMENT_CHAR_CAP;
    const body = trimmed ? slice.slice(0, SEGMENT_CHAR_CAP) : slice;
    return {
      id: segment.id,
      title: segment.title,
      chars: slice.length,
      preview: body.replace(/\s+/g, ' ').trim().slice(0, PREVIEW_CHARS),
      text: body,
      suggested: segment.suggested,
      confidence: segment.confidence,
      trimmed,
    };
  });
}

function uniqueName(name: string, used: Set<string>): string {
  if (!used.has(name)) {
    used.add(name);
    return name;
  }
  const dot = name.lastIndexOf('.');
  const stem = dot === -1 ? name : name.slice(0, dot);
  const ext = dot === -1 ? '' : name.slice(dot);
  let n = 2;
  while (used.has(`${stem}-${n}${ext}`)) n++;
  const unique = `${stem}-${n}${ext}`;
  used.add(unique);
  return unique;
}

interface KeptLine { start: number; end: number }

function splitKeep(text: string): KeptLine[] {
  const lines: KeptLine[] = [];
  let i = 0;
  while (i <= text.length) {
    const nl = text.indexOf('\n', i);
    if (nl === -1) {
      lines.push({ start: i, end: text.length });
      break;
    }
    lines.push({ start: i, end: nl + 1 });
    i = nl + 1;
    if (i === text.length) break;
  }
  return lines;
}
