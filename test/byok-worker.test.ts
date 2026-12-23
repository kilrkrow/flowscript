import { afterEach, describe, expect, it } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import worker, { ENDPOINTS, MODELS, claudeText, responsesText } from '../workers/byok/index.js';
import { EXTRACT_CHAR_CAP, LOCATE_PROMPT, SYSTEM_PROMPT } from '../server/prompts.js';

const ORIGIN = 'https://flowscript.foxanddoveconsulting.com';
const KEY = 'sk-test-0123456789';
const TEXT = '1. Receive alert\n2. Verify via CCTV\n3. If confirmed, call security';
const GRAPH = { nodes: [{ id: 'n1', label: 'Start', shape: 'start' }, { id: 'n2', label: 'End', shape: 'end' }], edges: [{ from: 'n1', to: 'n2' }] };

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

interface Seen { url: string; init: RequestInit }

function mockProvider(respond: (seen: Seen) => Response): Seen[] {
  const seen: Seen[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const s = { url: String(url), init };
    seen.push(s);
    return respond(s);
  }) as typeof fetch;
  return seen;
}

const claudeReply = (text: string) => Response.json({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }] });
const responsesReply = (text: string) => Response.json({ output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text }] }] });

function call(path: string, opts: { method?: string; origin?: string | null; key?: string | null; body?: unknown } = {}, env = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.origin !== null) headers.Origin = opts.origin ?? ORIGIN;
  if (opts.key !== null) headers['X-Model-Key'] = opts.key ?? KEY;
  const method = opts.method ?? 'POST';
  const body = method === 'POST' ? JSON.stringify(opts.body ?? { provider: 'claude', model: 'claude-haiku-5-5', text: TEXT }) : undefined;
  return worker.fetch(new Request(`https://flowscript.foxanddoveconsulting.com${path}`, { method, headers, body }), env);
}

describe('BYOK worker routes and guards', () => {
  it('serves only the two routes', async () => {
    mockProvider(() => { throw new Error('no provider call expected'); });
    expect((await call('/byok/v1/chat')).status).toBe(404);
    expect((await call('/compile')).status).toBe(404);
    expect((await call('/byok/v1/extract', { method: 'GET' })).status).toBe(404);
  });

  it('answers preflight only for the generator origin', async () => {
    const ok = await call('/byok/v1/extract', { method: 'OPTIONS' });
    expect(ok.status).toBe(204);
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect(ok.headers.get('Access-Control-Allow-Headers')).toContain('X-Model-Key');
    const bad = await call('/byok/v1/extract', { method: 'OPTIONS', origin: 'https://evil.example' });
    expect(bad.status).toBe(403);
    expect(bad.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('rejects a missing or foreign Origin before calling a provider', async () => {
    const seen = mockProvider(() => claudeReply(JSON.stringify(GRAPH)));
    expect((await call('/byok/v1/extract', { origin: null })).status).toBe(403);
    expect((await call('/byok/v1/extract', { origin: 'https://evil.example' })).status).toBe(403);
    expect(seen).toHaveLength(0);
  });

  it('validates key, provider, model, and text size', async () => {
    const seen = mockProvider(() => claudeReply(JSON.stringify(GRAPH)));
    expect((await call('/byok/v1/extract', { key: null })).status).toBe(400);
    expect((await call('/byok/v1/extract', { key: 'has spaces in it' })).status).toBe(400);
    expect((await call('/byok/v1/extract', { body: { provider: 'mistral', text: TEXT } })).status).toBe(400);
    expect((await call('/byok/v1/extract', { body: { provider: 'claude', model: 'claude-opus-5-5', text: TEXT } })).status).toBe(400);
    expect((await call('/byok/v1/extract', { body: { provider: 'claude', text: 'short' } })).status).toBe(400);
    expect((await call('/byok/v1/extract', { body: { provider: 'claude', text: 'x'.repeat(EXTRACT_CHAR_CAP + 1) } })).status).toBe(413);
    expect(seen).toHaveLength(0);
  });

  it('enforces the rate limit binding when present', async () => {
    mockProvider(() => claudeReply(JSON.stringify(GRAPH)));
    const keys: string[] = [];
    const env = { BYOK_LIMITER: { limit: async ({ key }: { key: string }) => { keys.push(key); return { success: false }; } } };
    const res = await worker.fetch(new Request('https://x/byok/v1/extract', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'X-Model-Key': KEY, 'CF-Connecting-IP': '203.0.113.9' },
      body: JSON.stringify({ provider: 'claude', text: TEXT }),
    }), env);
    expect(res.status).toBe(429);
    expect(keys).toEqual(['203.0.113.9']);
  });
});

describe('BYOK worker provider calls', () => {
  it('builds a fixed Claude request with the key only in x-api-key', async () => {
    const seen = mockProvider(() => claudeReply(JSON.stringify(GRAPH)));
    const res = await call('/byok/v1/extract');
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect((await res.json()).graph).toEqual(GRAPH);
    const { url, init } = seen[0];
    expect(url).toBe(ENDPOINTS.claude);
    const headers = init.headers as Record<string, string>;
    expect(headers['x-api-key']).toBe(KEY);
    const body = JSON.parse(String(init.body));
    expect(body.system).toBe(SYSTEM_PROMPT);
    expect(body.messages).toEqual([{ role: 'user', content: TEXT }]);
    expect(body.model).toBe('claude-haiku-5-5');
    expect(body.temperature).toBeUndefined();
    expect(String(init.body)).not.toContain(KEY);
  });

  it('uses the Responses API for OpenAI and Grok with a bearer key', async () => {
    for (const provider of ['openai', 'grok'] as const) {
      const seen = mockProvider(() => responsesReply(JSON.stringify(GRAPH)));
      const res = await call('/byok/v1/extract', { body: { provider, text: TEXT } });
      expect(res.status).toBe(200);
      expect(seen[0].url).toBe(ENDPOINTS[provider]);
      expect((seen[0].init.headers as Record<string, string>).authorization).toBe(`Bearer ${KEY}`);
      const body = JSON.parse(String(seen[0].init.body));
      expect(body.model).toBe(MODELS[provider][0]);
      expect(body.store).toBe(false);
      expect(body.input[0]).toEqual({ role: 'system', content: SYSTEM_PROMPT });
    }
  });

  it('runs Grok fast: no effort on the non-reasoning default, low effort on grok-4.7', async () => {
    const efforts: Record<string, unknown> = {};
    for (const model of MODELS.grok) {
      const seen = mockProvider(() => responsesReply(JSON.stringify(GRAPH)));
      const res = await call('/byok/v1/extract', { body: { provider: 'grok', model, text: TEXT } });
      expect(res.status).toBe(200);
      efforts[model] = JSON.parse(String(seen[0].init.body)).reasoning;
    }
    expect(MODELS.grok[0]).toBe('grok-4.20-0309-non-reasoning');
    expect(efforts['grok-4.20-0309-non-reasoning']).toBeUndefined();
    expect(efforts['grok-4.7']).toEqual({ effort: 'low' });
  });

  it('numbers lines and returns ranges for locate', async () => {
    const seen = mockProvider(() => claudeReply('[{"title":"A","startLine":1,"endLine":3}]'));
    const res = await call('/byok/v1/locate');
    expect(await res.json()).toEqual({ ranges: [{ title: 'A', startLine: 1, endLine: 3 }] });
    const body = JSON.parse(String(seen[0].init.body));
    expect(body.system).toBe(LOCATE_PROMPT);
    expect(body.messages[0].content.startsWith('1|1. Receive alert\n2|')).toBe(true);
  });

  it('maps provider errors and never forwards the provider body', async () => {
    const cases: [number, number][] = [[401, 401], [429, 429], [500, 502], [400, 502]];
    for (const [providerStatus, expected] of cases) {
      mockProvider(() => new Response(`{"error":"secret detail ${KEY}"}`, { status: providerStatus }));
      const res = await call('/byok/v1/extract');
      expect(res.status).toBe(expected);
      const text = await res.text();
      expect(text).not.toContain('secret detail');
      expect(text).not.toContain(KEY);
    }
  });

  it('retries once on unparseable output, then gives a short error', async () => {
    const seen = mockProvider(() => claudeReply('not json at all'));
    const res = await call('/byok/v1/extract');
    expect(res.status).toBe(502);
    expect(seen).toHaveLength(2);
    expect(await res.text()).not.toContain('not json');
  });

  it('reports a timeout cleanly', async () => {
    mockProvider(() => { throw new DOMException('timed out', 'TimeoutError'); });
    const res = await call('/byok/v1/extract');
    expect(res.status).toBe(504);
  });

  it('reads text from both response shapes and treats a refusal as no answer', () => {
    expect(claudeText({ content: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] })).toBe('ab');
    expect(claudeText({ stop_reason: 'refusal', content: [{ type: 'text', text: 'no' }] })).toBeNull();
    expect(responsesText({ output: [{ type: 'message', content: [{ type: 'output_text', text: 'x' }] }] })).toBe('x');
    expect(responsesText({})).toBeNull();
  });
});

describe('BYOK worker trust rule', () => {
  const dir = join(import.meta.dir, '../workers/byok');
  const toml = readFileSync(join(dir, 'wrangler.toml'), 'utf-8').replace(/#.*$/gm, '');

  it('has no storage bindings, secrets, vars, or service bindings', () => {
    for (const section of ['kv_namespaces', 'd1_databases', 'r2_buckets', 'durable_objects', 'vars', 'secrets',
      'services', 'queues', 'analytics_engine_datasets', 'hyperdrive', 'vectorize', 'ai', 'browser',
      'tail_consumers', 'logpush', 'secrets_store_secrets', 'workflows', 'dispatch_namespaces', 'mtls_certificates']) {
      expect(toml).not.toMatch(new RegExp(`^\\s*\\[{1,2}${section}\\b`, 'm'));
      expect(toml).not.toMatch(new RegExp(`^\\s*${section}\\s*=`, 'm'));
    }
  });

  it('keeps logs off and is served only on the generator route', () => {
    expect(toml).toMatch(/\[observability\]\s*\nenabled\s*=\s*false/);
    expect(toml).toMatch(/\[observability\.logs\]\s*\nenabled\s*=\s*false/);
    expect(toml).toMatch(/workers_dev\s*=\s*false/);
    expect(toml).toContain('pattern   = "flowscript.foxanddoveconsulting.com/byok/*"');
  });

  it('does not import the env-key client or log anything', () => {
    const src = readFileSync(join(dir, 'index.ts'), 'utf-8');
    expect(src).not.toMatch(/server\/llm/);
    expect(src).not.toMatch(/console\./);
    expect(src).not.toMatch(/process\.env/);
  });
});
