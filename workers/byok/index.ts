/**
 * FlowScript bring-your-own-key Worker
 *
 *   POST /byok/v1/extract  { provider, model, text } → { graph }
 *   POST /byok/v1/locate   { provider, model, text } → { ranges }
 *
 * The caller's model key arrives in the X-Model-Key header and is used for
 * this one request only. The Worker has no storage and no key of its own
 * (see wrangler.toml and test/byok-worker.test.ts). It never logs, never
 * echoes the key, and never forwards a provider's error body.
 *
 * The caller chooses only the provider, one allowlisted model, and the
 * procedure text. Prompts, hosts, and output limits are fixed here, so this
 * is not a general-purpose model relay.
 */

import {
  EXTRACT_CHAR_CAP,
  EXTRACT_MAX_TOKENS,
  LOCATE_CHAR_CAP,
  LOCATE_MAX_TOKENS,
  LOCATE_PROMPT,
  SYSTEM_PROMPT,
  numberLines,
  parseJsonGraph,
  parseProcedureRanges,
} from '../../server/prompts.js';

export type Provider = 'claude' | 'openai' | 'grok';

/** First entry is the default the page preselects. */
export const MODELS: Record<Provider, readonly string[]> = {
  claude: ['claude-haiku-5-5', 'claude-sonnet-5-5'],
  openai: ['gpt-6-luna', 'gpt-6.1-terra'],
  grok:   ['grok-4.20-0309-non-reasoning', 'grok-4.7'],
};

/** Fixed endpoints. There is no caller-supplied base URL. */
export const ENDPOINTS: Record<Provider, string> = {
  claude: 'https://api.anthropic.com/v1/messages',
  openai: 'https://api.openai.com/v1/responses',
  grok:   'https://api.grok.com/v1/responses',
};

export const ALLOWED_ORIGINS = ['https://flowscript.foxanddoveconsulting.com'];

const PROVIDER_TIMEOUT_MS = 75_000;
const MAX_BODY_BYTES = 300_000;
const ROUTES = {
  '/byok/v1/extract': 'extract',
  '/byok/v1/locate': 'locate',
} as const;

interface RateLimiter {
  limit(opts: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  /** Workers Rate Limiting binding. Absent in tests and `wrangler dev`. */
  BYOK_LIMITER?: RateLimiter;
}

type Route = typeof ROUTES[keyof typeof ROUTES];

class ClientError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = req.headers.get('Origin') ?? '';
    const cors = ALLOWED_ORIGINS.includes(origin) ? corsHeaders(origin) : {};
    try {
      return await handle(req, env, origin, cors);
    } catch (err) {
      if (err instanceof ClientError) return json({ error: err.message }, err.status, cors);
      return json({ error: 'Something went wrong in the key relay.' }, 500, cors);
    }
  },
};

async function handle(req: Request, env: Env, origin: string, cors: Record<string, string>): Promise<Response> {
  const route: Route | undefined = ROUTES[new URL(req.url).pathname as keyof typeof ROUTES];
  if (!route) return json({ error: 'Not found' }, 404, cors);

  if (!ALLOWED_ORIGINS.includes(origin)) {
    // Browser hygiene only: scripts can send any Origin. The rate limit,
    // fixed prompts, and model allowlist are what bound abuse.
    return json({ error: 'Origin not allowed.' }, 403, {});
  }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ error: 'Not found' }, 404, cors);

  if (env.BYOK_LIMITER) {
    const ip = req.headers.get('CF-Connecting-IP') ?? 'unknown';
    const { success } = await env.BYOK_LIMITER.limit({ key: ip });
    if (!success) return json({ error: 'Too many requests. Wait a minute and try again.' }, 429, cors);
  }

  const key = (req.headers.get('X-Model-Key') ?? '').trim();
  if (!key) throw new ClientError('Add your model key first.', 400);
  if (key.length > 400 || !/^[\x21-\x7e]+$/.test(key)) throw new ClientError('That key does not look right.', 400);

  const body = await readBody(req);
  const provider = body.provider as Provider;
  if (!Object.hasOwn(MODELS, provider)) throw new ClientError('Unknown provider.', 400);
  const model = typeof body.model === 'string' && body.model ? body.model : MODELS[provider][0];
  if (!MODELS[provider].includes(model)) throw new ClientError('That model is not offered here.', 400);
  if (typeof body.text !== 'string' || body.text.trim().length < 20) {
    throw new ClientError('The procedure text is too short.', 400);
  }
  const cap = route === 'extract' ? EXTRACT_CHAR_CAP : LOCATE_CHAR_CAP;
  if (body.text.length > cap) {
    throw new ClientError(`The text is over ${cap.toLocaleString('en-US')} characters.`, 413);
  }

  if (route === 'extract') {
    const graph = await withOneRetry(() =>
      complete(provider, model, key, SYSTEM_PROMPT, body.text as string, EXTRACT_MAX_TOKENS).then(parseJsonGraph));
    return json({ graph }, 200, cors);
  }
  const ranges = await withOneRetry(() =>
    complete(provider, model, key, LOCATE_PROMPT, numberLines(body.text as string), LOCATE_MAX_TOKENS)
      .then(parseProcedureRanges));
  return json({ ranges }, 200, cors);
}

async function readBody(req: Request): Promise<Record<string, unknown>> {
  const declared = Number(req.headers.get('Content-Length') ?? '0');
  if (declared > MAX_BODY_BYTES) throw new ClientError('Request too large.', 413);
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) throw new ClientError('Request too large.', 413);
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch { /* fall through */ }
  throw new ClientError('Invalid JSON body.', 400);
}

/** Retry once when the model's answer does not parse. Provider errors are not retried. */
async function withOneRetry<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof ClientError) throw err;
  }
  try {
    return await run();
  } catch (err) {
    if (err instanceof ClientError) throw err;
    throw new ClientError('The model did not return a usable diagram. Try again.', 502);
  }
}

async function complete(
  provider: Provider,
  model: string,
  key: string,
  system: string,
  user: string,
  maxTokens: number,
): Promise<string> {
  const request = provider === 'claude'
    ? claudeRequest(model, key, system, user, maxTokens)
    : responsesRequest(provider, model, key, system, user, maxTokens);

  let res: Response;
  try {
    res = await fetch(ENDPOINTS[provider], { ...request, signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS) });
  } catch (err) {
    if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw new ClientError('The model took too long to answer. Try a shorter procedure.', 504);
    }
    throw new ClientError('Could not reach the model provider.', 502);
  }
  if (!res.ok) {
    // Drain and drop the provider's body: it can echo request details.
    await res.body?.cancel();
    throw providerError(res.status);
  }
  const data = await res.json().catch(() => null) as unknown;
  const text = provider === 'claude' ? claudeText(data) : responsesText(data);
  if (text === null) throw new ClientError('The model did not answer.', 502);
  return text;
}

function claudeRequest(model: string, key: string, system: string, user: string, maxTokens: number): RequestInit {
  return {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: user }],
      output_config: { effort: 'low' },
    }),
  };
}

function responsesRequest(provider: Provider, model: string, key: string, system: string, user: string, maxTokens: number): RequestInit {
  const body: Record<string, unknown> = {
    model,
    input: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    max_output_tokens: maxTokens,
    store: false,
  };
  // grok-4.7 always reasons and defaults to high effort, which is slow; the
  // non-reasoning Grok default takes no effort setting.
  if (provider === 'openai' || model === 'grok-4.7') body.reasoning = { effort: 'low' };
  return {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'authorization': `Bearer ${key}`,
    },
    body: JSON.stringify(body),
  };
}

/** Anthropic Messages: text blocks in `content`. A refusal has no usable text. */
export function claudeText(data: unknown): string | null {
  const msg = data as { stop_reason?: string; content?: { type?: string; text?: string }[] } | null;
  if (!msg || !Array.isArray(msg.content) || msg.stop_reason === 'refusal') return null;
  const text = msg.content.filter(b => b?.type === 'text' && typeof b.text === 'string').map(b => b.text).join('');
  return text || null;
}

/** Responses API (OpenAI, xAI): `output_text` parts inside `message` items. */
export function responsesText(data: unknown): string | null {
  const resp = data as { output?: { type?: string; content?: { type?: string; text?: string }[] }[] } | null;
  if (!resp || !Array.isArray(resp.output)) return null;
  const text = resp.output
    .filter(item => item?.type === 'message' && Array.isArray(item.content))
    .flatMap(item => item.content!)
    .filter(part => part?.type === 'output_text' && typeof part.text === 'string')
    .map(part => part.text)
    .join('');
  return text || null;
}

function providerError(status: number): ClientError {
  if (status === 401 || status === 403) return new ClientError('The provider rejected that key.', 401);
  if (status === 402) return new ClientError('The provider says this key has no credit left.', 402);
  if (status === 429) return new ClientError('The provider is rate-limiting this key. Wait and try again.', 429);
  if (status === 400 || status === 404) return new ClientError('The provider refused the request for this model.', 502);
  return new ClientError(`The model provider had an error (${status}). Try again shortly.`, 502);
}

function corsHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Model-Key',
    'Access-Control-Max-Age': '600',
    'Vary': 'Origin',
  };
}

function json(body: unknown, status: number, extra: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...extra,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}
