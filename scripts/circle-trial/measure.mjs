// 016 TG-1610 (NFR-1603), local part: Today, a dose tap and its undo, on D1 and in one object.
//   node scripts/circle-trial/measure.mjs [rounds]
// Both run in the same local Worker with the same made-up chart. Each round sends every request to
// both, the first one alternating, one at a time, so load on this computer hits both alike.
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readD1Migrations } from '@cloudflare/vitest-plugin';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '../..');
const rounds = Number(process.argv[2] ?? 300);
const port = await new Promise((done) => {
  const free = createServer().listen(0, () => {
    const { port } = free.address();
    free.close(() => done(port));
  });
});
const DAYS = 30;
const base = `http://localhost:${port}`;
const state = await mkdtemp(path.join(tmpdir(), 'circle-trial-'));
const server = spawn(
  process.execPath,
  [
    path.join(root, 'node_modules/wrangler/bin/wrangler.js'),
    ...['dev', '--local', '--config', path.join(here, 'wrangler.jsonc')],
    ...['--port', String(port), '--persist-to', state, '--log-level', 'error'],
    ...['--var', `TRIAL_ID:${state}`],
  ],
  { cwd: here, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, CI: '1' } },
);

class Side {
  cookies = new Map();
  constructor(name) {
    this.name = name;
  }
  async req(method, url, body) {
    const headers = { 'X-Trial': this.name, 'Content-Type': 'application/json' };
    if (this.cookies.size)
      headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    const t = performance.now();
    const res = await fetch(base + url, { method, headers, body: body && JSON.stringify(body) });
    const text = await res.text();
    const ms = performance.now() - t;
    for (const c of res.headers.getSetCookie()) {
      const [k, v] = c.split(';')[0].split('=');
      this.cookies.set(k, v);
    }
    if (!res.ok)
      throw new Error(`${this.name} ${method} ${url}: ${res.status} ${text.slice(0, 200)}`);
    return { ms, body: text ? JSON.parse(text) : null };
  }
}

const at = (list, p) => list[Math.min(list.length - 1, Math.floor(list.length * p))];
const show = (list) => {
  const s = [...list].sort((a, b) => a - b);
  return `p50 ${at(s, 0.5).toFixed(1)}  p95 ${at(s, 0.95).toFixed(1)}`;
};

try {
  for (let i = 0; ; i++) {
    const r = await fetch(`${base}/trial/ready`, { signal: AbortSignal.timeout(1000) }).catch(
      () => null,
    );
    if ((await r?.text()) === state) break;
    if (i > 100 || server.exitCode !== null) throw new Error('the local Worker did not start');
    await new Promise((r) => setTimeout(r, 200));
  }
  const migrations = await readD1Migrations(path.join(root, 'migrations'));
  const sides = [new Side('d1'), new Side('object')];
  const items = new Map();
  for (const s of sides) {
    const first = await s.req('POST', '/trial/migrate', migrations);
    console.log(
      `${s.name}: ${migrations.length} migrations in ${first.ms.toFixed(0)} ms`,
      first.body,
    );
    if (s.name === 'object') {
      const again = [];
      for (let i = 0; i < 50; i++)
        again.push((await s.req('POST', '/trial/migrate', migrations)).ms);
      console.log(`object: nothing to migrate, ms: ${show(again)}`);
    }
    await s.req('POST', '/api/setup', {
      setupCode: 'trial-only',
      recipientName: 'Someone',
      timeZone: 'UTC',
      adminName: 'Omar',
      pin: '482915',
    });
    // Ten items, due from midnight on, as in a family's chart; then a month of readings.
    const ids = [];
    for (let i = 0; i < 10; i++)
      ids.push(
        (
          await s.req('POST', '/api/schedule', {
            kind: 'medicine',
            name: `Pills ${i}`,
            doseText: '1 tablet',
            times: ['00:00', '00:01'],
            countToday: true,
          })
        ).body.id,
      );
    items.set(s, ids);
    for (let i = 0; i < DAYS * 8; i++)
      await s.req('POST', '/api/measurements', {
        kind: 'urine',
        volumeMl: 200 + i,
      });
  }
  const ms = {};
  const add = (what, s, n) => ((ms[what] ??= {})[s.name] ??= []).push(n);
  for (let i = -20; i < rounds; i++) {
    for (const s of i % 2 ? sides : [...sides].reverse()) {
      const today = await s.req('GET', '/api/today');
      const dose = today.body.doses.find((d) => !d.record);
      const tap = await s.req('POST', '/api/doses', {
        itemId: dose.itemId,
        at: dose.at,
        status: 'given',
      });
      const undo = await s.req('POST', `/api/doses/${tap.body.record.id}/undo`, {});
      if (i < 0) continue; // warm-up
      add('Today', s, today.ms);
      add('Dose tap', s, tap.ms);
      add('Undo', s, undo.ms);
    }
  }
  console.log(`\n${rounds} rounds, ms seen by a client on this computer`);
  for (const [what, by] of Object.entries(ms))
    for (const [side, list] of Object.entries(by))
      console.log(`${what.padEnd(9)} ${side.padEnd(7)} ${show(list)}`);
  const end = await sides[1].req('POST', '/trial/migrate', migrations);
  console.log(`\nobject's database: ${(end.body.bytes / 1024).toFixed(0)} KB`);
} finally {
  server.kill();
  await rm(state, { recursive: true, force: true });
}
