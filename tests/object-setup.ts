// 016 TG-1610: runs today's API tests with the app inside a circle's own object. Loaded only by
// vitest.object.config.ts. No test file knows about it.
//
// - `app.request` with the usual env runs wholly inside the object, on its SQLite.
// - A test that queries `env.DB` itself, or passes its own wrapped env, reaches the same database
//   from outside, one hop per call.
import { env, reset } from 'cloudflare:test';
import { afterEach, beforeEach } from 'vitest';
import { app } from '../src/worker';
import { circleDb } from '../src/worker/lib/circleDb';
import { setClock } from '../src/worker/lib/clock';
import { setOutbound } from '../src/worker/lib/outbound';
import { inCircle, migrateCircle } from './support/circle-object';

const NAME = 'only';
const STATEMENT = Symbol('statement');
type Bound = { query: string; values: unknown[] };
type Hop = D1PreparedStatement & { [STATEMENT]: Bound };

const build = (db: D1Database, { query, values }: Bound) => {
  const s = db.prepare(query);
  return values.length ? s.bind(...values) : s;
};

function statement(query: string, values: unknown[] = []): Hop {
  const call =
    (method: 'first' | 'all' | 'run' | 'raw') =>
    (...args: unknown[]) =>
      inCircle(NAME, (db) =>
        (build(db, { query, values })[method] as (...a: unknown[]) => Promise<unknown>)(...args),
      );
  return {
    [STATEMENT]: { query, values },
    bind: (...v: unknown[]) => statement(query, v),
    first: call('first'),
    all: call('all'),
    run: call('run'),
    raw: call('raw'),
  } as unknown as Hop;
}

const outside = {
  prepare: (query: string) => statement(query),
  batch: (list: Hop[]) =>
    inCircle(NAME, (db) => db.batch(list.map((s) => build(db, s[STATEMENT])))),
} as unknown as D1Database;

const original = app.request;
app.request = (async (input: string, init: RequestInit, given: typeof env, ctx?: unknown) => {
  if (given !== env || ctx) return original(input, init, given, ctx as ExecutionContext);
  const { status, headers, body } = await inCircle(NAME, async (_db, storage, state) => {
    const res = await original(input, init, { ...env, DB: circleDb(storage) }, {
      waitUntil: (p: Promise<unknown>) => state.waitUntil(p),
    } as ExecutionContext);
    return { status: res.status, headers: [...res.headers], body: await res.arrayBuffer() };
  });
  return new Response(body.byteLength ? body : null, { status, headers });
}) as typeof app.request;

Object.defineProperty(env, 'DB', { value: outside, configurable: true, writable: true });

// Instead of tests/setup.ts. D1 is never migrated here, so anything still using it would fail.
/** Tests that cannot run here as written, why, and what covers the same rule instead. */
const NOT_HERE: Record<string, string> = {
  'NFR-1301: 0015 on a chart in use keeps every item, version and entry as it was':
    'Cloudflare’s applyD1Migrations takes only a real D1; tests/unit/circle-db.test.ts upgrades an object from every version',
  'NFR-1805: the migration only adds; rows from before are as they were':
    'as NFR-1301: applyD1Migrations takes only a real D1; tests/unit/circle-db.test.ts upgrades an object from every version',
  'FR-040: two admins removing each other at once: exactly one succeeds, the other gets last_admin':
    'the first removal finishes before the second is signed in, so the loser is signed out (401), not last_admin; tests/api/circle-object.test.ts keeps the rule',
};

beforeEach(async (ctx) => {
  const why = NOT_HERE[ctx.task.name];
  if (why) ctx.skip(why);
  await migrateCircle(NAME);
});

afterEach(async () => {
  setClock(null);
  setOutbound(null);
  await reset();
});
