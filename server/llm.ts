/**
 * LLM call: raw SOP text → JsonGraph
 *
 * Uses any OpenAI-compatible API endpoint. Supports:
 *   - OpenAI          (default)
 *   - Groq            (set BASE_URL + MODEL)
 *   - Ollama          (BASE_URL=http://localhost:11434/v1, no key needed)
 *   - Any OAI-compat  (set BASE_URL + MODEL + API_KEY)
 *
 * Env vars:
 *   LLM_API_KEY    — API key (required for cloud providers)
 *   LLM_BASE_URL   — base URL (default: https://api.openai.com/v1)
 *   LLM_MODEL      — model name (default: gpt-4o-mini)
 */

import type { JsonGraph } from '../src/compiler/json-to-flow.js';
import type { LineRange } from './ingest.js';

const BASE_URL = (process.env.LLM_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, '');
const MODEL    = process.env.LLM_MODEL    ?? 'gpt-4o-mini';
const API_KEY  = process.env.LLM_API_KEY  ?? '';

const SYSTEM_PROMPT = `\
You are a process analyst. Extract the steps and decision points from the provided \
SOP or procedure text and return them as a JSON process graph.

Return ONLY a valid JSON object — no markdown, no explanation, no code fences.

Schema:
{
  "title": "string (optional — diagram title from the document)",
  "nodes": [
    { "id": "n1", "label": "concise step label", "shape": "start|end|process|decision|subprocess|io|note" }
  ],
  "edges": [
    { "from": "n1", "to": "n2" },
    { "from": "n2", "to": "n3", "condition": "yes" },
    { "from": "n3", "to": "n2", "condition": "no", "retry": true }
  ]
}

Rules:
- First node must have shape "start". Final node(s) must have shape "end".
- Use "decision" for any branching step; include "condition" ("yes"/"no" or a short label) on ALL edges leaving a decision node.
- Set "retry": true on any edge that loops back to an earlier step.
- Keep labels under 40 characters. Split long labels across fewer words.
- Every node must appear in at least one edge. Every path must terminate at an "end" node.
- Use "subprocess" for reusable procedures, "note" for cautions/warnings, "io" for data inputs/outputs.
- Extract only the procedural steps — omit scope statements, definitions, and policy references.`;

export async function extractGraph(sopText: string): Promise<JsonGraph> {
  return parseJsonGraph(await complete(SYSTEM_PROMPT, sopText, 4096));
}

function parseJsonGraph(raw: string): JsonGraph {
  // Strip markdown code fences if present
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .trim();

  try {
    return JSON.parse(cleaned) as JsonGraph;
  } catch {
    // Last resort: find the first { ... } block
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try { return JSON.parse(match[0]) as JsonGraph; } catch { /* fall through */ }
    }
    throw new Error(`LLM returned invalid JSON. Raw response:\n${raw.slice(0, 500)}`);
  }
}

const LOCATE_PROMPT = `\
You split a document that may contain several procedures.
Return ONLY a JSON array. No markdown, no explanation.
Each item is { "title": string, "startLine": number, "endLine": number }.
Line numbers are 1-based and inclusive. Ranges must not overlap.
Include every real procedure. Omit the table of contents, revision history, and cover page.
If the document is one procedure, return one item covering it.`;

/** Ask the model where the procedures are. Used only when the heuristic is unsure. */
export async function locateProcedures(text: string): Promise<LineRange[]> {
  const numbered = text.split(/\r?\n/).map((line, i) => `${i + 1}|${line}`).join('\n');
  const raw = await complete(LOCATE_PROMPT, numbered, 2048);
  return parseProcedureRanges(raw);
}

export function parseProcedureRanges(raw: string): LineRange[] {
  const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
  const parsed = parseLoose(cleaned);
  const list = Array.isArray(parsed) ? parsed : (parsed as { procedures?: unknown }).procedures;
  if (!Array.isArray(list)) {
    throw new Error(`LLM returned no procedure list. Raw response:\n${raw.slice(0, 500)}`);
  }
  return list.flatMap(item => {
    if (!item || typeof item !== 'object') return [];
    const row = item as { title?: unknown; startLine?: unknown; endLine?: unknown };
    const title = typeof row.title === 'string' ? row.title.trim() : '';
    const startLine = Number(row.startLine);
    const endLine = Number(row.endLine);
    if (!title || !Number.isFinite(startLine) || !Number.isFinite(endLine)) return [];
    return [{ title, startLine, endLine }];
  });
}

async function complete(system: string, user: string, maxTokens: number): Promise<string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (API_KEY) headers['Authorization'] = `Bearer ${API_KEY}`;
  const res = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0.1,
      max_tokens: maxTokens,
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`LLM API error ${res.status}: ${err}`);
  }
  const data = await res.json() as { choices: Array<{ message: { content: string } }> };
  return data.choices[0]?.message?.content ?? '';
}

function parseLoose(cleaned: string): unknown {
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/[[{][\s\S]*[\]}]/);
    if (match) return JSON.parse(match[0]);
    throw new Error(`LLM returned invalid JSON. Raw response:\n${cleaned.slice(0, 500)}`);
  }
}

export function hasApiKey(): boolean {
  return !!API_KEY || BASE_URL.includes('localhost'); // Ollama needs no key
}

/** True when diagrams should be built from the text instead of calling a model. */
export function useStubGraph(): boolean {
  return process.env.LLM_STUB === '1' || !hasApiKey();
}
