import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import worker, { INSERT_SQL, normalizeEmail, type Env } from '../workers/signup/index.js';

const ORIGIN = 'https://flowscript.foxanddoveconsulting.com';

function fakeDb(fail = false) {
  const rows: unknown[][] = [];
  const db: Env['DB'] = {
    prepare(sql: string) {
      expect(sql).toBe(INSERT_SQL);
      return {
        bind: (...values: unknown[]) => ({
          run: async () => {
            if (fail) throw new Error('db down');
            rows.push(values);
            return {};
          },
        }),
      };
    },
  };
  return { db, rows };
}

function call(env: Env, opts: { path?: string; method?: string; origin?: string | null; body?: unknown } = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.origin !== null) headers.Origin = opts.origin ?? ORIGIN;
  const method = opts.method ?? 'POST';
  const body = method === 'POST' ? JSON.stringify(opts.body ?? { email: 'Pat@Example.com ' }) : undefined;
  return worker.fetch(new Request(`${ORIGIN}${opts.path ?? '/signup'}`, { method, headers, body }), env);
}

describe('signup worker', () => {
  it('saves a trimmed, lower-cased address with a date', async () => {
    const { db, rows } = fakeDb();
    const res = await call({ DB: db });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(rows.length).toBe(1);
    expect(rows[0][0]).toBe('pat@example.com');
    expect(Number.isNaN(Date.parse(String(rows[0][1])))).toBe(false);
  });

  it('serves only POST /signup', async () => {
    const { db, rows } = fakeDb();
    expect((await call({ DB: db }, { path: '/byok/v1/extract' })).status).toBe(404);
    expect((await call({ DB: db }, { method: 'GET' })).status).toBe(404);
    expect(rows.length).toBe(0);
  });

  it('rejects a missing or foreign Origin', async () => {
    const { db, rows } = fakeDb();
    expect((await call({ DB: db }, { origin: null })).status).toBe(403);
    expect((await call({ DB: db }, { origin: 'https://evil.example' })).status).toBe(403);
    expect(rows.length).toBe(0);
  });

  it('rejects addresses that do not look right', async () => {
    const { db, rows } = fakeDb();
    for (const email of ['', 'nope', 'a@b', 'x@y.c', 'a b@c.com', 42, `${'a'.repeat(250)}@x.com`]) {
      expect((await call({ DB: db }, { body: { email } })).status).toBe(400);
    }
    expect((await call({ DB: db }, { body: ['pat@example.com'] })).status).toBe(400);
    expect(rows.length).toBe(0);
  });

  it('drops a filled-in hidden field without saving', async () => {
    const { db, rows } = fakeDb();
    const res = await call({ DB: db }, { body: { email: 'bot@example.com', website: 'http://spam' } });
    expect(res.status).toBe(200);
    expect(rows.length).toBe(0);
  });

  it('applies the rate limit before saving', async () => {
    const { db, rows } = fakeDb();
    const env: Env = { DB: db, SIGNUP_LIMITER: { limit: async () => ({ success: false }) } };
    expect((await call(env)).status).toBe(429);
    expect(rows.length).toBe(0);
  });

  it('does not echo database errors', async () => {
    const res = await call({ DB: fakeDb(true).db });
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain('db down');
  });

  it('normalizes plain addresses', () => {
    expect(normalizeEmail(' Sam.Lee+news@Mail.Example.org ')).toBe('sam.lee+news@mail.example.org');
  });
});

describe('signup worker config', () => {
  const toml = readFileSync(join(import.meta.dir, '..', 'workers/signup/wrangler.toml'), 'utf-8');

  it('keeps logging off', () => {
    expect(toml).toMatch(/\[observability\]\s*\nenabled\s*=\s*false/);
    expect(toml).toMatch(/\[observability\.logs\]\s*\nenabled\s*=\s*false/);
  });

  it('binds only the D1 table and the rate limiter', () => {
    expect(toml).not.toMatch(/\[\[kv_namespaces\]\]|\[\[r2_buckets\]\]|\[vars\]|\[\[services\]\]/);
    expect(toml).toContain('binding       = "DB"');
  });
});
