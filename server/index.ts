#!/usr/bin/env bun
/**
 * FlowScript Web Server
 *
 * Self-hosted: paste a URL, text, or upload a file — get an SVG flowchart.
 *
 * Env vars:
 *   LLM_API_KEY            API key for your LLM provider (OpenAI, Groq, etc.)
 *   LLM_BASE_URL           OpenAI-compatible base URL (default: https://api.openai.com/v1)
 *   LLM_MODEL              Model name (default: gpt-4o-mini)
 *   LLM_STUB=1             Build diagrams from the text. No model call.
 *   FLOW_PUBLIC=1          Public-site cap of 5 procedures per request (self-hosted: no limit).
 *   MAX_SOPS_PER_REQUEST   Override that cap.
 *   PORT                   HTTP port (default: 3000)
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import { jsonToFlow } from '../src/compiler/json-to-flow.js';
import { render, type WatermarkConfig } from '../src/index.js';

const WATERMARK: WatermarkConfig = {
  lines:   ['Created with FlowScript', 'flowscript.foxanddoveconsulting.com'],
  url:     'https://flowscript.foxanddoveconsulting.com',
  opacity: 0.35,
};
import { extractFromUrl, extractFromFile } from './extract.js';
import { extractGraph, hasApiKey, locateProcedures, useStubGraph } from './llm.js';
import { detectDocument, exportZip, generateProcedures, sopLimitJson, stubGraph } from './ingest.js';

const PORT = parseInt(process.env.PORT ?? '3000', 10);
const LANDING_HTML = readFileSync(join(import.meta.dir, 'ui/landing.html'), 'utf-8');
const UI_HTML      = readFileSync(join(import.meta.dir, 'ui/index.html'),   'utf-8');
const EDITOR_HTML  = readFileSync(join(import.meta.dir, 'ui/editor.html'),  'utf-8');

// ── Request handlers ──────────────────────────────────────────────────────────

async function readIncomingText(req: Request): Promise<string> {
  const contentType = req.headers.get('content-type') ?? '';
  if (contentType.includes('multipart/form-data')) {
    const form = await req.formData();
    const url  = form.get('url')  as string | null;
    const text = form.get('text') as string | null;
    const file = form.get('file') as File   | null;
    if (url?.trim()) return extractFromUrl(url.trim());
    if (file && file.size > 0) {
      const buf = Buffer.from(await file.arrayBuffer());
      return extractFromFile(file.name, buf);
    }
    if (text?.trim()) return text.trim();
    throw new Error('Provide a URL, file, or text.');
  }
  const body = await req.json() as { url?: string; text?: string };
  if (body.url?.trim()) return extractFromUrl(body.url.trim());
  if (body.text?.trim()) return body.text.trim();
  throw new Error('Provide url or text.');
}

function renderFlow(flow: string): string {
  return render(flow, { watermark: WATERMARK });
}

async function graphFor(title: string, text: string) {
  if (useStubGraph()) return stubGraph(title, text);
  return extractGraph(text);
}

async function handleGenerate(req: Request): Promise<Response> {
  let sopText = '';
  try {
    sopText = await readIncomingText(req);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: message }, 400);
  }

  if (sopText.length < 20) {
    return json({ error: 'Extracted text too short — check the source.' }, 400);
  }

  // The single-diagram route still caps the whole document. Multi-SOP ingest
  // caps each procedure instead, so later procedures are not cut off.
  const MAX_CHARS = 40_000;
  if (sopText.length > MAX_CHARS) sopText = sopText.slice(0, MAX_CHARS);

  const graph = await graphFor('Diagram', sopText);
  const flow  = jsonToFlow(graph);
  const svg   = renderFlow(flow);
  return json({ flow, svg });
}

async function handleDetect(req: Request): Promise<Response> {
  const text = await readIncomingText(req);
  if (text.trim().length < 20) {
    return json({ error: 'Extracted text too short — check the source.' }, 400);
  }
  const locate = useStubGraph() ? undefined : locateProcedures;
  const segments = await detectDocument(text, locate);
  return json({ segments, limit: sopLimitJson(), stub: useStubGraph() });
}

async function handleIngestGenerate(req: Request): Promise<Response> {
  const body = await req.json() as { segments?: { id: string; title: string; text: string }[] };
  const segments = body.segments ?? [];
  if (segments.length === 0) return json({ error: 'No procedures selected.' }, 400);
  const results = await generateProcedures(
    segments,
    (text) => graphFor('Procedure', text),
    renderFlow,
  );
  return json({ results, stub: useStubGraph() });
}

async function handleExport(req: Request): Promise<Response> {
  const body = await req.json() as { procedures?: { title: string; flow: string }[] };
  const procedures = (body.procedures ?? []).filter(p => p.flow?.trim());
  if (procedures.length === 0) return json({ error: 'Nothing to export.' }, 400);
  const bytes = exportZip(procedures, renderFlow);
  return new Response(bytes, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': 'attachment; filename="procedures.zip"',
    },
  });
}

// ── Router ────────────────────────────────────────────────────────────────────

const server = Bun.serve({
  port: PORT,

  async fetch(req) {
    const url = new URL(req.url);

    // Status — lets the UI know if the server is ready
    if (url.pathname === '/status') {
      return json({
        ok: true,
        apiKeySet: hasApiKey(),
        stub: useStubGraph(),
        model: process.env.LLM_MODEL ?? 'gpt-4o-mini',
        sopLimit: sopLimitJson(),
      });
    }

    // Landing page
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      return new Response(LANDING_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }

    // SOP generator
    if (req.method === 'GET' && url.pathname === '/generate') {
      return new Response(UI_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }

    // Live editor
    if (req.method === 'GET' && url.pathname === '/editor') {
      return new Response(EDITOR_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }

    // Browser bundle — served from the built editor/ directory
    if (req.method === 'GET' && url.pathname === '/flowscript.js') {
      const file = Bun.file(join(import.meta.dir, '../editor/flowscript.js'));
      return new Response(file, { headers: { 'Content-Type': 'application/javascript; charset=utf-8' } });
    }

    // Monaco language support for the editor (rename, autocomplete, hints)
    if (req.method === 'GET' && url.pathname === '/flowscript-language.js') {
      const file = Bun.file(join(import.meta.dir, '../editor/flowscript-language.js'));
      return new Response(file, { headers: { 'Content-Type': 'application/javascript; charset=utf-8' } });
    }

    if (req.method === 'POST' && url.pathname === '/ingest/detect') {
      try {
        return await handleDetect(req);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const status = message.startsWith('Provide') ? 400 : 500;
        return json({ error: message }, status);
      }
    }

    if (req.method === 'POST' && url.pathname === '/ingest/generate') {
      try {
        return await handleIngestGenerate(req);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const status = message.startsWith('Too many') ? 400 : 500;
        return json({ error: message }, status);
      }
    }

    if (req.method === 'POST' && url.pathname === '/ingest/export') {
      try {
        return await handleExport(req);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return json({ error: message }, 400);
      }
    }

    // Generate endpoint (document → LLM → SVG). One diagram. Kept for callers
    // that already post here. The checklist uses /ingest/*.
    if (req.method === 'POST' && url.pathname === '/generate') {
      try {
        return await handleGenerate(req);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return json({ error: message }, 500);
      }
    }

    // Compile endpoint (JsonGraph → SVG, no LLM)
    if (req.method === 'POST' && url.pathname === '/compile') {
      try {
        const graph = await req.json();
        const flow  = jsonToFlow(graph);
        const svg   = render(flow, { watermark: WATERMARK });
        return json({ flow, svg });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return json({ error: message }, 400);
      }
    }

    return new Response('Not found', { status: 404 });
  },
});

console.log(`\n  FlowScript ✦ http://localhost:${PORT}\n`);
if (!hasApiKey()) {
  console.warn('  ⚠  LLM_API_KEY not set — diagrams use the local stub.\n' +
               '     Set it via env var or use Ollama (LLM_BASE_URL=http://localhost:11434/v1)\n');
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
