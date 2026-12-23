/**
 * FlowScript "tell me when it opens" sign-up Worker
 *
 *   POST /signup  { email, website? } → { ok: true }
 *
 * Saves one email address and the date to a D1 table, nothing else. It is
 * separate from the BYOK relay on purpose: that relay must stay storage-free
 * (see test/byok-worker.test.ts). Logging stays off so addresses are not
 * recorded anywhere but the table.
 *
 * The answer is the same whether the address is new or already listed, so
 * the form cannot be used to check who has signed up. `website` is a hidden
 * field people never fill in; a request that fills it is dropped quietly.
 */

export const ALLOWED_ORIGINS = ['https://flowscript.foxanddoveconsulting.com'];
export const MAX_EMAIL_LENGTH = 254;
const MAX_BODY_BYTES = 2_000;

interface RateLimiter {
  limit(opts: { key: string }): Promise<{ success: boolean }>;
}

interface D1Statement {
  bind(...values: unknown[]): { run(): Promise<unknown> };
}

export interface Env {
  DB: { prepare(sql: string): D1Statement };
  /** Workers Rate Limiting binding. Absent in tests and `wrangler dev`. */
  SIGNUP_LIMITER?: RateLimiter;
}

export const INSERT_SQL = 'INSERT OR IGNORE INTO signups (email, created_at) VALUES (?, ?)';

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (new URL(req.url).pathname !== '/signup') return json({ error: 'Not found' }, 404);
    if (req.method !== 'POST') return json({ error: 'Not found' }, 404);
    if (!ALLOWED_ORIGINS.includes(req.headers.get('Origin') ?? '')) {
      return json({ error: 'Origin not allowed.' }, 403);
    }

    if (env.SIGNUP_LIMITER) {
      const ip = req.headers.get('CF-Connecting-IP') ?? 'unknown';
      const { success } = await env.SIGNUP_LIMITER.limit({ key: ip });
      if (!success) return json({ error: 'Too many tries. Wait a minute and try again.' }, 429);
    }

    const body = await readBody(req);
    if (!body) return json({ error: 'Invalid request.' }, 400);
    if (typeof body.website === 'string' && body.website.trim()) return json({ ok: true }, 200);

    const email = normalizeEmail(body.email);
    if (!email) return json({ error: 'That email address does not look right.' }, 400);

    try {
      await env.DB.prepare(INSERT_SQL).bind(email, new Date().toISOString()).run();
    } catch {
      return json({ error: 'Something went wrong. Please try again later.' }, 500);
    }
    return json({ ok: true }, 200);
  },
};

/** Trimmed, lower-cased address, or null when it is not a plausible email. */
export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length < 3 || email.length > MAX_EMAIL_LENGTH) return null;
  return /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/.test(email) ? email : null;
}

async function readBody(req: Request): Promise<Record<string, unknown> | null> {
  if (Number(req.headers.get('Content-Length') ?? '0') > MAX_BODY_BYTES) return null;
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function json(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
