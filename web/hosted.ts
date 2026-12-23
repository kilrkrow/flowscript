/**
 * Browser side of the hosted generator (docs/generate/). The self-hosted
 * Bun server does intake, detection, rendering, and export on the server.
 * On the public site there is no server, so the same code runs here, and
 * only the model call leaves the browser, through the BYOK Worker.
 */

import { render, type WatermarkConfig } from '../src/index.js';
import type { JsonGraph } from '../src/compiler/json-to-flow.js';
import { htmlToText, stripRtf } from '../server/extract.js';
import {
  detectDocument,
  exportZip as zipProcedures,
  generateProcedures,
  stubGraph,
  type DetectedSegment,
  type GeneratedProcedure,
  type LineRange,
} from '../server/ingest.js';
import { MODELS, type Provider } from '../workers/byok/index.js';
import { SAMPLE_TEXT, exampleGraphFor } from './examples.js';

export { MODELS, SAMPLE_TEXT };

/** Same cap the server applies with FLOW_PUBLIC=1. */
export const PUBLIC_LIMIT = 5;
const BYOK_BASE = '/byok/v1';

const WATERMARK: WatermarkConfig = {
  lines:   ['Created with FlowScript', 'flowscript.foxanddoveconsulting.com'],
  url:     'https://flowscript.foxanddoveconsulting.com',
  opacity: 0.35,
};

export function renderFlow(flow: string): string {
  return render(flow, { watermark: WATERMARK });
}

export interface ModelChoice {
  provider: Provider;
  model: string;
  key: string;
}

/** Text from an uploaded file, read in the browser. Nothing is uploaded. */
export async function readFileText(file: File): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'pdf') {
    const { extractText, getDocumentProxy } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
    const { text } = await extractText(pdf, { mergePages: true });
    return (Array.isArray(text) ? text.join('\n') : text).trim();
  }
  if (ext === 'docx') {
    const mammoth = await import('mammoth');
    const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
    return htmlToText(result.value);
  }
  const text = await file.text();
  return ext === 'rtf' ? stripRtf(text) : text;
}

/** Heuristic split; the model locator runs only when it is unsure and a key is set. */
export function detect(text: string, choice: ModelChoice | null): Promise<DetectedSegment[]> {
  const locate = choice
    ? async (body: string) => (await byok<{ ranges: LineRange[] }>('locate', body, choice)).ranges
    : undefined;
  return detectDocument(text, locate);
}

export type GraphSource = 'model' | 'example' | 'stub';

/**
 * Build diagrams for the ticked procedures. With a key, each goes to the
 * model. Without one, sample sections use their prebuilt example graphs and
 * anything else gets the text-only stub.
 */
export async function generate(
  items: { id: string; title: string; text: string }[],
  choice: ModelChoice | null,
): Promise<{ results: GeneratedProcedure[]; source: GraphSource }> {
  let source: GraphSource = choice ? 'model' : 'example';
  const extract = async (text: string): Promise<JsonGraph> => {
    if (choice) return (await byok<{ graph: JsonGraph }>('extract', text, choice)).graph;
    const example = exampleGraphFor(text);
    if (example) return example;
    source = 'stub';
    return stubGraph('Procedure', text);
  };
  const results = await generateProcedures(items, extract, renderFlow, PUBLIC_LIMIT);
  return { results, source };
}

export function exportZip(procedures: { title: string; flow: string }[]): Blob {
  return new Blob([zipProcedures(procedures, renderFlow) as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
}

async function byok<T>(route: 'extract' | 'locate', text: string, choice: ModelChoice): Promise<T> {
  const res = await fetch(`${BYOK_BASE}/${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Model-Key': choice.key },
    body: JSON.stringify({ provider: choice.provider, model: choice.model, text }),
  });
  const data = await res.json().catch(() => ({})) as { error?: string };
  if (!res.ok || data.error) throw new Error(data.error ?? `Key relay error (${res.status}).`);
  return data as T;
}
