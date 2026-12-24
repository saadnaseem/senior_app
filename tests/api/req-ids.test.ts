// IMP-294: requirements no test was named after, checked at the API.
import {
  applyD1Migrations,
  createExecutionContext,
  env,
  reset,
  waitOnExecutionContext,
} from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import worker from '../../src/worker';
import { sweep } from '../../src/worker/lib/alerts';
import { setOutbound } from '../../src/worker/lib/outbound';
import { DAY, MIN, Phone, countingEnv, freezeClock, joinAs, setupCircle } from './helpers';

const START = Date.parse('2026-12-06T02:00:00Z'); // 07:00 in Karachi
const EIGHT = '2026-12-06T03:00:00.000Z';

async function morning() {
  const advance = freezeClock(START);
  const c = await setupCircle();
  const add = async (b: object) => (await c.owner.req('POST', '/api/schedule', b)).body;
  const pill = await add({ kind: 'medicine', name: 'Pills', times: ['08:00'] });
  const vitamin = await add({ kind: 'medicine', name: 'Vitamin D', times: ['08:00'] });
  return { ...c, add, pill, vitamin, advance };
}

describe('CK-280 times the server reads', () => {
  const BAD = [
    '2026-12-06 10:00',
    'Dec 13 2026',
    '2026-12-06',
    '2026-12-06T08:05',
    '2026-02-30T08:05:00Z',
    '12',
  ];

  it('FR-280: at, givenAt and takenAt without a zone, or on no real day, are refused and save nothing', async () => {
    const { owner, pill, advance } = await morning();
    advance(70 * MIN);
    for (const bad of BAD) {
      const tries = [
        ['/api/doses', { itemId: pill.id, at: bad, status: 'given' }],
        ['/api/doses', { itemId: pill.id, at: EIGHT, status: 'given', givenAt: bad }],
        ['/api/doses/all', { doses: [{ itemId: pill.id, at: bad }] }],
        ['/api/doses/all', { doses: [{ itemId: pill.id, at: EIGHT }], givenAt: bad }],
        ['/api/measurements', { kind: 'urine', volumeMl: 200, takenAt: bad }],
        ['/api/alerts/snooze', { itemId: pill.id, at: bad }],
      ] as const;
      for (const [path, body] of tries) {
        const r = await owner.req('POST', path, body);
        expect([path, bad, r.status, r.body.error?.code]).toEqual([
          path,
          bad,
          400,
          'invalid_input',
        ]);
      }
    }
    const today = (await owner.req('GET', '/api/today')).body;
    expect(today.doses.every((d: { record: unknown }) => d.record === null)).toBe(true);
    expect(today.urine).toEqual([]);
  });

  it('FR-280: an offset is a zone too: 08:05+05:00 is 03:05Z', async () => {
    const { owner, pill, advance } = await morning();
    advance(70 * MIN);
    const r = await owner.req('POST', '/api/doses', {
      itemId: pill.id,
      at: '2026-12-06T08:00:00+05:00',
      status: 'given',
      givenAt: '2026-12-06T08:05:00+05:00',
    });
    expect(r.status).toBe(201);
    expect(r.body.record.givenAt).toBe('2026-12-06T03:05:00.000Z');
  });
});

describe('CK-281 Give all follows the row’s rule', () => {
  const both = (a: { id: string }, b: { id: string }, at = EIGHT) => ({
    doses: [
      { itemId: a.id, at },
      { itemId: b.id, at },
    ],
  });

  it('FR-281: 15 minutes early is refused, 14 is not', async () => {
    const { owner, pill, vitamin, advance } = await morning();
    advance(45 * MIN);
    const early = await owner.req('POST', '/api/doses/all', both(pill, vitamin));
    expect(early.status).toBe(400);
    expect(early.body.error.message).toBe('Mark these one by one.');
    advance(MIN);
    expect((await owner.req('POST', '/api/doses/all', both(pill, vitamin))).status).toBe(201);
  });

  it('FR-281: yesterday’s "Not marked" doses are refused and stay open', async () => {
    const { owner, pill, vitamin, advance } = await morning();
    advance(DAY + 2 * 60 * MIN);
    const r = await owner.req('POST', '/api/doses/all', both(pill, vitamin));
    expect(r.status).toBe(400);
    // On yesterday's own day: they are not on Today (003 FR-259, D-047).
    const y = (await owner.req('GET', '/api/history/2026-12-06')).body.doses;
    expect(y.map((d: { record: unknown }) => d.record)).toEqual([null, null]);
  });

  it('FR-281: my own repeat is 200 with nothing "already marked"; another phone’s names each item', async () => {
    const { owner, token, pill, vitamin, advance } = await morning();
    const ayesha = new Phone('203.0.113.2');
    await joinAs(ayesha, token, { newName: 'Ayesha' });
    advance(70 * MIN);
    expect((await owner.req('POST', '/api/doses/all', both(pill, vitamin))).status).toBe(201);
    const again = await owner.req('POST', '/api/doses/all', both(pill, vitamin));
    expect([again.status, again.body.alreadyMarked]).toEqual([200, []]);
    const other = await ayesha.req('POST', '/api/doses/all', both(pill, vitamin));
    expect(other.status).toBe(200);
    expect(
      other.body.alreadyMarked.map((m: { itemId: string; by: string }) => [m.itemId, m.by]).sort(),
    ).toEqual([pill.id, vitamin.id].sort().map((id) => [id, 'Omar']));
  });
});

/** Every message the bot sends, with the moment it went. */
function telegram(clock: () => number) {
  const sent: { at: number; text: string }[] = [];
  setOutbound(async (url, init) => {
    if (url.includes('/sendMessage'))
      sent.push({ at: clock(), text: JSON.parse(String(init?.body)).text as string });
    return Response.json({ ok: true });
  });
  return sent;
}

describe('CK-401 alerts on time', () => {
  it('NFR-401, FR-505: run by the cron at any second of the minute, each stage goes within a minute, with a link', async () => {
    const advance = freezeClock(START);
    let t = START;
    const c = await setupCircle();
    const sent = telegram(() => t);
    await c.owner.req('POST', '/api/schedule', {
      kind: 'insulin',
      name: 'Insulin',
      times: ['08:00'],
    });
    await c.owner.req('POST', '/api/alerts/telegram', {
      chatId: '-1001234',
      chatTitle: 'Dad care',
    });
    sent.length = 0;
    const eight = Date.parse(EIGHT);
    // Cloudflare may start the minute's run late in the minute.
    for (let m = -5; m <= 130; m++) {
      const next = eight + m * MIN + (((m + 5) * 7919) % 60_000);
      advance(next - t);
      t = next;
      const ctx = createExecutionContext();
      await worker.scheduled({} as ScheduledController, env, ctx);
      await waitOnExecutionContext(ctx);
    }
    const stages = [0, 30, 45, 60, 75, 90, 105, 120];
    expect(sent).toHaveLength(stages.length);
    stages.forEach((min, i) => {
      const late = sent[i]!.at - (eight + min * MIN);
      expect(late, `stage ${min}`).toBeGreaterThanOrEqual(0);
      expect(late, `stage ${min}`).toBeLessThan(MIN);
      expect(sent[i]!.text).toMatch(/\nhttps:\/\/care\.test\/$/);
    });
  });
});

describe('Secrets', () => {
  it('NFR-501, NFR-602: no answer or log line ever holds the bot token or the private push key', async () => {
    const { owner, pill, advance } = await morning();
    const lines: string[] = [];
    const spies = (['log', 'warn', 'error'] as const).map((k) => {
      const real = console[k];
      console[k] = (...a: unknown[]) => void lines.push(a.map(String).join(' '));
      return () => (console[k] = real);
    });
    try {
      // Telegram and the push service both fail, with the address (and so the token) in the error.
      setOutbound(async (url) => {
        throw new Error(`could not reach ${url}`);
      });
      const seen: string[] = [];
      const ask = async (method: string, path: string, body?: object) =>
        seen.push((await owner.req(method, path, body)).text);
      await ask('POST', '/api/alerts/telegram', { chatId: '-1001234', chatTitle: 'Dad care' });
      await ask('GET', '/api/alerts/telegram/groups');
      await ask('POST', '/api/alerts/push/subscribe', {
        endpoint: 'https://fcm.googleapis.com/fcm/send/sub/1',
        keys: {
          p256dh:
            'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
          auth: 'tBHItJI5svbpez7KI4CCXg',
        },
      });
      await ask('POST', '/api/alerts/test-all');
      await ask('POST', '/api/alerts/push/test');
      advance(61 * MIN);
      const r = await sweep(env);
      expect(r.failures).toBeGreaterThan(0);
      await ask('GET', '/api/alerts/settings');
      await ask('GET', '/api/today');
      await ask('GET', '/api/export');
      expect(seen.join()).toContain(pill.id);
      const all = [...seen, ...lines].join('\n');
      expect(lines.length).toBeGreaterThan(0);
      for (const secret of [env.TELEGRAM_BOT_TOKEN!, env.VAPID_PRIVATE_KEY!])
        expect(all).not.toContain(secret);
    } finally {
      spies.forEach((undo) => undo());
    }
  });
});

describe('Queries per screen', () => {
  it('NFR-701, NFR-703, NFR-801, NFR-1001: one request each, and no more queries on a long chart', async () => {
    const { owner, pill, advance } = await morning();
    const count = async (path: string) => {
      const { env: counted, stats } = countingEnv();
      owner.env = counted;
      const r = await owner.req('GET', path);
      owner.env = env;
      expect(r.status).toBe(200);
      return stats.calls;
    };
    // What the sign-in check alone asks on every request: this range is refused before any read.
    const { env: bare, stats } = countingEnv();
    owner.env = bare;
    expect((await owner.req('GET', '/api/trends?days=5')).status).toBe(400);
    owner.env = env;
    const AUTH = stats.calls;
    expect(AUTH).toBeLessThanOrEqual(2);
    const limits = {
      '/api/history': 4,
      // NFR-703 says 8; it is 11 since FR-722 and FR-724 (reported under IMP-294). This holds it there.
      '/api/history/activity': 11,
      // NFR-801 says 4; the family's own readings (012) made it 5 (reported under IMP-294).
      '/api/trends?days=90': 5,
      // NFR-1001: the fifth is the emergency info (015 FR-1509).
      '/api/export?year=2026': 5,
    };
    const first: Record<string, number> = {};
    for (const [path, max] of Object.entries(limits)) {
      first[path] = await count(path);
      expect(first[path], path).toBeLessThanOrEqual(max + AUTH);
    }
    for (let i = 0; i < 20; i++) {
      advance(DAY);
      await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 200 });
      await owner.req('POST', '/api/doses', {
        itemId: pill.id,
        at: new Date(Date.parse(EIGHT) + i * DAY).toISOString(),
        status: 'given',
      });
    }
    for (const path of Object.keys(limits)) expect(await count(path), path).toBe(first[path]);
  });
});

describe('CK-1301m the as-needed migration', () => {
  it('NFR-1301: 0015 on a chart in use keeps every item, version and entry as it was', async () => {
    const at = env.TEST_MIGRATIONS.findIndex((m) => m.name.startsWith('0015'));
    expect(at).toBe(14);
    await reset();
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS.slice(0, at));
    const T = '2026-12-01T05:00:00.000Z';
    await env.DB.batch(
      [
        `INSERT INTO circle (id, recipient_name, time_zone, pin_hash, pin_salt, invite_token, created_at)
         VALUES ('c', 'Dad', 'Asia/Karachi', 'h', 's', 't', '${T}')`,
        `INSERT INTO member (id, circle_id, name, name_key, is_admin, created_at)
         VALUES ('m', 'c', 'Omar', 'omar', 1, '${T}')`,
        ...['medicine', 'custom'].map(
          (k) => `INSERT INTO care_item (id, circle_id, kind, created_at, created_by, is_custom)
         VALUES ('${k}', 'c', 'medicine', '${T}', 'm', ${k === 'custom' ? 1 : 0})`,
        ),
        ...[1, 2].map(
          (v) => `INSERT INTO care_item_version
         (item_id, version, name, dose_text, times, effective_from, changed_by, change)
         VALUES ('medicine', ${v}, 'Pills ${v}', '5 mg', '["08:00"]', '${T}', 'm', '${v === 1 ? 'add' : 'edit'}')`,
        ),
        `INSERT INTO custom_entry
         (id, circle_id, item_id, value, unit, taken_at, care_date, recorded_by, recorded_at)
         VALUES ('e', 'c', 'custom', 123, 'mg/dL', '${T}', '2026-12-01', 'm', '${T}')`,
      ].map((q) => env.DB.prepare(q)),
    );
    const read = async () =>
      Promise.all(
        ['care_item', 'care_item_version', 'custom_entry'].map(
          async (t) => (await env.DB.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all()).results,
        ),
      );
    const [items, versions, entries] = await read();
    expect([items!.length, versions!.length, entries!.length]).toEqual([2, 2, 1]);
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS.slice(0, at + 1));
    const after = await read();
    expect(after[0]).toEqual(items);
    // Two new columns, empty: no limit appears on an old medicine.
    expect(after[1]).toEqual(versions!.map((v) => ({ ...v, gap_hours: null, max_per_day: null })));
    expect(after[2]).toEqual(entries);
  });
});
