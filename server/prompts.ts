/**
 * Prompts and response parsing shared by the self-hosted server (server/llm.ts)
 * and the public bring-your-own-key Worker (workers/byok). Pure: no env, no I/O,
 * so the Worker can import it without pulling in the env-key client.
 */

import type { JsonGraph } from '../src/compiler/json-to-flow.js';
import type { LineRange } from './ingest.js';

/** Most text sent to the model for one procedure. */
export const EXTRACT_CHAR_CAP = 40_000;
/** Most text sent to the locator. Above this the heuristic split is kept. */
export const LOCATE_CHAR_CAP = 60_000;
export const EXTRACT_MAX_TOKENS = 4096;
export const LOCATE_MAX_TOKENS = 2048;

export const SYSTEM_PROMPT = `\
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

export const LOCATE_PROMPT = `\
You split a document that may contain several procedures.
Return ONLY a JSON array. No markdown, no explanation.
Each item is { "title": string, "startLine": number, "endLine": number }.
Line numbers are 1-based and inclusive. Ranges must not overlap.
Include every real procedure. Omit the table of contents, revision history, and cover page.
If the document is one procedure, return one item covering it.`;

/** Prefix each line with its 1-based number, the form LOCATE_PROMPT expects. */
export function numberLines(text: string): string {
  return text.split(/\r?\n/).map((line, i) => `${i + 1}|${line}`).join('\n');
}

export function parseJsonGraph(raw: string): JsonGraph {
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

function parseLoose(cleaned: string): unknown {
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/[[{][\s\S]*[\]}]/);
    if (match) return JSON.parse(match[0]);
    throw new Error(`LLM returned invalid JSON. Raw response:\n${cleaned.slice(0, 500)}`);
  }
}
