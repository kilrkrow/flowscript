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
import {
  EXTRACT_MAX_TOKENS,
  LOCATE_MAX_TOKENS,
  LOCATE_PROMPT,
  SYSTEM_PROMPT,
  numberLines,
  parseJsonGraph,
  parseProcedureRanges,
} from './prompts.js';

export { parseProcedureRanges };

const BASE_URL = (process.env.LLM_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, '');
const MODEL    = process.env.LLM_MODEL    ?? 'gpt-4o-mini';
const API_KEY  = process.env.LLM_API_KEY  ?? '';

export async function extractGraph(sopText: string): Promise<JsonGraph> {
  return parseJsonGraph(await complete(SYSTEM_PROMPT, sopText, EXTRACT_MAX_TOKENS));
}

/** Ask the model where the procedures are. Used only when the heuristic is unsure. */
export async function locateProcedures(text: string): Promise<LineRange[]> {
  const raw = await complete(LOCATE_PROMPT, numberLines(text), LOCATE_MAX_TOKENS);
  return parseProcedureRanges(raw);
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

export function hasApiKey(): boolean {
  return !!API_KEY || BASE_URL.includes('localhost'); // Ollama needs no key
}

/** True when diagrams should be built from the text instead of calling a model. */
export function useStubGraph(): boolean {
  return process.env.LLM_STUB === '1' || !hasApiKey();
}
