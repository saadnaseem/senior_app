// Reminders must arrive (IMP-237 to IMP-249): what happens when a sweep dies, a service hangs, a
// phone stops answering or a dose is marked mid-sweep, and how anyone finds out.
import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { describe, expect, it, vi } from 'vitest';
import worker, { app } from '../../src/worker';
import { pruneAlerts, sweep } from '../../src/worker/lib/alerts';
import { setOutbound } from '../../src/worker/lib/outbound';
import { DAY, MIN, Phone, freezeClock, joinAs, setupCircle } from './helpers';

const keys = {
  p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
  auth: 'tBHItJI5svbpez7KI4CCXg',
};
const START = Date.parse('2026-12-06T02:00:00Z'); // 07:00 in Karachi
const EIGHT = '2026-12-06T03:00:00.000Z';
const phoneUrl = (n: number | string) => `https://fcm.googleapis.com/fcm/send/${n}`;

/** Telegram and the push services, with single ones down, hanging or answering oddly. */
function services() {
  const s = {
    telegram: 'ok' as 'ok' | 'hang' | number,
    down: new Set<string>(),
    tried: [] as string[],
    tg: [] as string[],
    push: [] as string[],
    urgency: [] as (string | null)[],
  };
  setOutbound(async (url, init) => {
    s.tried.push(url);
    if (url.includes('api.telegram.org')) {
      if (s.telegram === 'hang') return new Promise<Response>(() => {});
      if (s.telegram !== 'ok') return Response.json({ ok: false }, { status: s.telegram });
      s.tg.push(JSON.parse(String(init?.body)).text as string);
      return Response.json({ ok: true });
    }
    if (s.down.has(url)) return new Response(null, { status: 403 });
    s.push.push(url);
    s.urgency.push(new Headers(init?.headers).get('Urgency'));
    return new Response(null, { status: 201 });
  });
  return s;
}

/** Omar (admin, phone 1), the group, and doses at these times: [name, HH:MM]. */
async function world(doses: [string, string][] = [['Insulin', '08:00']]) {
  const advance = freezeClock(START);
  const c = await setupCircle();
  const items: Record<string, string> = {};
  for (const [name, time] of doses)
    items[name] = (
      await c.owner.req('POST', '/api/schedule', { kind: 'medicine', name, times: [time] })
    ).body.id;
  const s = services();
  await c.owner.req('POST', '/api/alerts/telegram', { chatId: '-1001234', chatTitle: 'Dad care' });
  await c.owner.req('POST', '/api/alerts/push/subscribe', { endpoint: phoneUrl(1), keys });
  s.tg.length = 0;
  s.tried.length = 0;
  let elapsed = 0;
  /** Move the clock to HH:MM in Karachi. */
  const to = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    const ms = ((h! - 7) * 60 + m!) * MIN;
    advance(ms - elapsed);
    elapsed = ms;
  };
  const run = (e: typeof env = env) => sweep(e, START + elapsed);
  const give = (name: string, at = EIGHT) =>
    c.owner.req('POST', '/api/doses', { itemId: items[name], at, status: 'given' });
  const coverage = async () =>
    (await c.owner.req('GET', '/api/alerts/settings')).body.coverage as {
      phones: number;
      people: number;
      who: { name: string; phones: number; devices: object[] }[];
    };
  return { ...c, items, s, to, run, give, coverage, advance };
}

/** The database with hooks: `sql` runs as each statement is prepared, `batch` before each batch. */
function hookedEnv(hooks: { sql?: (q: string) => void; batch?: () => Promise<void> }) {
  const DB = new Proxy(env.DB, {
    get(target, prop) {
      if (prop === 'prepare')
        return (q: string) => {
          hooks.sql?.(q);
          return target.prepare(q);
        };
      if (prop === 'batch')
        return async (sts: D1PreparedStatement[]) => {
          await hooks.batch?.();
          return target.batch(sts);
        };
      const v = Reflect.get(target, prop) as unknown;
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
  return { ...env, DB } as typeof env;
}

const row = (key = 's0') =>
  env.DB.prepare('SELECT * FROM alert_sent WHERE key = ?').bind(key).first<{
    attempts: number;
    pending: string | null;
    delivered_at: string | null;
  }>();

/** Subscribe n more phones for a member, straight into the database. */
async function addPhones(memberId: string, n: number) {
  await env.DB.batch(
    Array.from({ length: n }, (_, i) =>
      env.DB.prepare(
        `INSERT INTO push_subscription (id, member_id, endpoint, p256dh, auth, created_at)
         VALUES (?, ?, ?, ?, ?, '2026-12-06T02:00:00.000Z')`,
      ).bind(`x${i}`, memberId, phoneUrl(`x${i}`), keys.p256dh, keys.auth),
    ),
  );
}

describe('CK-409 a sweep that dies loses nothing (IMP-237)', () => {
  const dying = () =>
    hookedEnv({
      sql: (q) => {
        if (q.includes('FROM push_subscription')) throw new Error('D1 went away');
      },
    });

  it('FR-409: a sweep that died after claiming is retried by the next sweep', async () => {
    const { to, run, s } = await world();
    to('08:00');
    await expect(run(dying())).rejects.toThrow('D1 went away');
    expect(s.tried).toEqual([]);
    expect(await row()).toMatchObject({ pending: '["all"]', delivered_at: null, attempts: 1 });
    to('08:02');
    expect(await run()).toMatchObject({ sent: 0, retried: 1, telegram: 1, push: 1 });
    expect(s.tg).toHaveLength(1);
    expect(s.tg[0]).toContain('Dad: Insulin 8:00 AM is due now.');
    expect(s.push).toEqual([phoneUrl(1)]);
    to('08:03');
    expect(await run()).toMatchObject({ sent: 0, retried: 0 });
    expect(await row()).toMatchObject({ pending: null, attempts: 2 });
  });

  it('FR-409: a claim younger than 90 s is not retried', async () => {
    const { to, run, s } = await world();
    to('08:00');
    await expect(run(dying())).rejects.toThrow();
    to('08:01'); // the first sweep may still be sending
    expect(await run()).toMatchObject({ sent: 0, retried: 0 });
    expect(s.tried).toEqual([]);
  });

  it('FR-409: when only the outcome was lost, the alert is repeated once, not lost', async () => {
    const { to, run, s } = await world();
    let batches = 0;
    const e = hookedEnv({
      batch: async () => {
        if (++batches === 2) throw new Error('D1 went away'); // 1 claims, 2 writes the outcome
      },
    });
    to('08:00');
    await expect(run(e)).rejects.toThrow('D1 went away');
    expect(s.tg).toHaveLength(1);
    for (const m of ['08:02', '08:03', '08:04']) {
      to(m);
      await run();
    }
    expect([s.tg.length, s.push.length]).toEqual([2, 2]);
  });

  it('FR-409: one alert that fails does not stop the others of the same sweep', async () => {
    const { to, run, s } = await world([
      ['Early', '07:30'],
      ['Insulin', '08:00'],
    ]);
    let failed = false;
    const e = hookedEnv({
      sql: (q) => {
        if (failed || !q.includes('FROM push_subscription')) return;
        failed = true;
        throw new Error('D1 went away');
      },
    });
    to('08:00');
    await expect(run(e)).rejects.toThrow('D1 went away');
    expect(s.tg).toHaveLength(1);
  });

  it('FR-412/FR-409: a failed combined alert is retried as one message', async () => {
    const { to, run, s, give } = await world([
      ['Insulin', '08:00'],
      ['Pills', '08:00'],
      ['Vitamin', '08:00'],
    ]);
    s.telegram = 500;
    to('08:00');
    expect(await run()).toMatchObject({ sent: 3, telegram: 0, push: 1 });
    s.telegram = 'ok';
    await give('Pills');
    to('08:01');
    expect(await run()).toMatchObject({ retried: 2, telegram: 1, push: 0 });
    expect(s.tg).toHaveLength(1);
    expect(s.tg[0]).toContain('2 doses at 8:00 AM are due now: Insulin, Vitamin.');
    expect(s.push).toHaveLength(1);
  });
});

describe('CK-404 a dose marked while the sweep runs (IMP-248)', () => {
  it("FR-404: a dose marked between the sweep's read and its send is not alerted", async () => {
    const { to, run, s, give } = await world([
      ['Insulin', '08:00'],
      ['Pills', '08:00'],
    ]);
    to('08:00');
    let first = true;
    const e = hookedEnv({
      batch: async () => {
        if (first) expect((await give('Insulin')).status).toBe(201);
        first = false;
      },
    });
    expect(await run(e)).toMatchObject({ open: 2, sent: 1 });
    expect(s.tg).toHaveLength(1);
    expect(s.tg[0]).toContain('Dad: Pills 8:00 AM is due now.');
    expect(s.tg[0]).not.toContain('Insulin');
  });

  it('FR-404: nor is a retry sent for it', async () => {
    const { to, run, s, give } = await world();
    s.telegram = 500;
    to('08:00');
    await run();
    s.telegram = 'ok';
    to('08:01');
    let given: Promise<unknown> | null = null;
    // Marked after the sweep read the chart, just before it takes the retry.
    const base = hookedEnv({});
    const DB = new Proxy(base.DB, {
      get(target, prop) {
        const v = Reflect.get(target, prop) as unknown;
        if (prop !== 'prepare') return v;
        return (q: string) => {
          const st = target.prepare(q);
          if (!q.startsWith('UPDATE alert_sent SET attempts')) return st;
          return {
            bind: (...a: unknown[]) => ({
              all: async () => {
                given = give('Insulin');
                await given;
                return st.bind(...a).all();
              },
            }),
          };
        };
      },
    });
    expect(await run({ ...base, DB })).toMatchObject({ retried: 0, telegram: 0 });
    expect(given).not.toBeNull();
    expect(s.tg).toEqual([]);
  });
});

describe('CK-414 a slow service holds nobody up (IMP-238)', () => {
  it('FR-414: a hung Telegram does not delay phones', async () => {
    const { to, run, s } = await world();
    s.telegram = 'hang';
    to('08:00');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      let done = false;
      const p = run().finally(() => (done = true));
      while (!s.push.length) await scheduler.wait(5);
      expect(done).toBe(false); // the phone has it while Telegram is still waited for
      while (!done) {
        await vi.advanceTimersByTimeAsync(5000);
        await scheduler.wait(5);
      }
      expect(await p).toMatchObject({ push: 1, telegram: 0, failures: 1 });
    } finally {
      vi.useRealTimers();
    }
    expect(s.tried.filter((u) => u.includes('telegram'))).toHaveLength(1); // not tried in a row
    expect(await row()).toMatchObject({ pending: '["telegram"]' });
    s.telegram = 'ok';
    to('08:01');
    expect(await run()).toMatchObject({ retried: 1, telegram: 1, push: 0 });
  });

  it('FR-414: "too many requests" waits for the next sweep instead of asking again at once', async () => {
    const { to, run, s } = await world();
    s.telegram = 429;
    to('08:00');
    await run();
    expect(s.tried.filter((u) => u.includes('telegram'))).toHaveLength(1);
    expect(await row()).toMatchObject({ pending: '["telegram"]' });
  });

  it('007 FR-602: a reminder push carries Urgency high', async () => {
    const { to, run, s } = await world();
    to('08:00');
    await run();
    expect(s.urgency).toEqual(['high']);
  });
});

describe('CK-N403 a stopped sweep is noticed (IMP-239)', () => {
  const health = async (e: typeof env = env) => {
    const r = await app.request('/api/health', {}, e);
    return { status: r.status, ...((await r.json()) as { ok: boolean; sweepAgeMin: number }) };
  };

  it('NFR-403: health reports a stale sweep', async () => {
    const { to, run } = await world();
    to('07:10');
    await run();
    to('07:15');
    expect(await health()).toMatchObject({ status: 200, ok: true, sweepAgeMin: 5 });
    to('07:16');
    expect(await health()).toMatchObject({ status: 503, ok: false, sweepAgeMin: 6 });
    await run();
    expect(await health()).toMatchObject({ status: 200, ok: true, sweepAgeMin: 0 });
  });

  it('NFR-403: Today carries the sweep age', async () => {
    const { to, run, owner } = await world();
    expect((await owner.req('GET', '/api/today')).body.sweepAgeMin).toBeNull();
    await run();
    to('07:07');
    expect((await owner.req('GET', '/api/today')).body.sweepAgeMin).toBe(7);
  });

  it('NFR-403: before setup, and before the first sweep, nothing is called an outage', async () => {
    expect(await health()).toMatchObject({ status: 200, ok: true, sweepAgeMin: null });
    const { to } = await world();
    to('09:00');
    expect(await health()).toMatchObject({ status: 200, ok: true, sweepAgeMin: null });
  });

  it('NFR-403: a sweep that failed does not count as finished; no database is a 503', async () => {
    const { to, run } = await world();
    await run();
    const broken = hookedEnv({
      sql: (q) => {
        if (q.includes('FROM push_subscription') || q.includes('FROM circle'))
          throw new Error('D1 went away');
      },
    });
    to('08:00');
    await expect(run(broken)).rejects.toThrow();
    expect(await health()).toMatchObject({ status: 503, sweepAgeMin: 60 });
    expect(await health(broken)).toMatchObject({ status: 503, ok: false, sweepAgeMin: null });
  });
});

describe('CK-N404 the sweep stays cheap (IMP-241, IMP-242)', () => {
  it("NFR-404: the sweep's queries use an index", async () => {
    const { to, run, s, owner } = await world([
      ['Insulin', '08:00'],
      ['Pills', '08:00'],
    ]);
    await owner.req('POST', '/api/alerts/bp-limit', { systolic: 180, diastolic: null });
    const seen = new Set<string>();
    const e = hookedEnv({ sql: (q) => void seen.add(q) });
    s.telegram = 500;
    s.down.add(phoneUrl(1));
    to('08:00');
    await owner.req('POST', '/api/measurements', { kind: 'bp', systolic: 190, diastolic: 90 });
    await vi.waitFor(async () =>
      expect(await row('bp')).toMatchObject({ pending: expect.stringContaining('telegram') }),
    );
    await run(e);
    to('08:01');
    await run(e); // the retries' statements too
    await pruneAlerts(e, START);
    expect(seen.size).toBeGreaterThan(12);
    const scans: string[] = [];
    for (const q of seen) {
      const n = Math.max(
        (q.match(/\?(?!\d)/g) ?? []).length,
        ...[...q.matchAll(/\?(\d)/g)].map((m) => Number(m[1])),
      );
      const plan = await env.DB.prepare(`EXPLAIN QUERY PLAN ${q}`)
        .bind(...Array.from({ length: n }, () => '[]'))
        .all<{ detail: string }>();
      for (const { detail } of plan.results)
        if (/^SCAN (?!circle|\(|CONSTANT|.*VIRTUAL TABLE)/.test(detail))
          scans.push(`${detail}: ${q}`);
    }
    expect(scans).toEqual([]);
  });

  it('NFR-404: looking a dose up by its entry or reading uses an index', async () => {
    for (const col of ['entry_id', 'measurement_id']) {
      const plan = await env.DB.prepare(
        `EXPLAIN QUERY PLAN SELECT id FROM dose_record WHERE ${col} = ?`,
      )
        .bind('x')
        .all<{ detail: string }>();
      expect(plan.results[0]!.detail).toContain('SEARCH dose_record USING INDEX');
    }
  });

  it('NFR-405: alert rows older than 7 days are pruned; dose records are not', async () => {
    const { to, run, owner, give, advance, items } = await world([
      ['Insulin', '08:00'],
      ['Pills', '08:00'],
    ]);
    to('08:00');
    await run();
    await owner.req('POST', '/api/alerts/snooze', { itemId: items.Pills, at: EIGHT });
    await owner.req('POST', '/api/alerts/end', { itemId: items.Pills, at: EIGHT });
    await give('Insulin');
    const counts = async () => {
      const n = (t: string) => env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first<number>('n');
      return Promise.all(['alert_sent', 'dose_snooze', 'alert_mute', 'dose_record'].map(n));
    };
    const cron = async () => {
      const ctx = createExecutionContext();
      await worker.scheduled({} as ScheduledController, env, ctx);
      await waitOnExecutionContext(ctx);
    };
    // 10:17 UTC is 15:17 in Karachi: the daily prune, first within the 7 days, then past them.
    to('15:17');
    advance(6 * DAY);
    await cron();
    expect(await counts()).toEqual([2, 1, 1, 1]);
    advance(DAY - MIN);
    await cron();
    expect(await counts()).toEqual([2, 1, 1, 1]); // 7 days on, but not yet the minute
    advance(MIN);
    await cron();
    expect(await counts()).toEqual([0, 0, 0, 1]);
  });

  it('NFR-406: one VAPID signature per push origin per sweep', async () => {
    const { to, run, s, ownerId, owner } = await world([
      ['Early', '07:30'],
      ['Insulin', '08:00'],
    ]);
    await addPhones(ownerId, 4);
    await owner.req('POST', '/api/alerts/push/subscribe', {
      endpoint: 'https://web.push.apple.com/abc',
      keys,
    });
    to('08:00'); // two alerts to six phones on two push services
    const sign = vi.spyOn(crypto.subtle, 'sign');
    try {
      await run();
      const vapid = sign.mock.calls.filter(([a]) => typeof a === 'object' && a.name === 'ECDSA');
      expect(vapid).toHaveLength(2);
    } finally {
      sign.mockRestore();
    }
    expect(s.push).toHaveLength(12);
  });

  it('NFR-406: a sweep with 20 phones makes at most 45 outbound calls; the rest go next time', async () => {
    const { to, run, s, ownerId, coverage } = await world([
      ['A', '07:15'],
      ['B', '07:30'],
      ['C', '08:00'],
    ]);
    await addPhones(ownerId, 19);
    to('08:00'); // three alerts, 63 calls in all
    await run();
    // 21 + 21 + 1: the third alert's Telegram call keeps room for its two repeats.
    expect(s.tried).toHaveLength(43);
    expect(s.tg).toHaveLength(3);
    to('08:01');
    await run();
    expect(s.tried).toHaveLength(63);
    for (let i = 0; i < 19; i++)
      expect(s.push.filter((u) => u === phoneUrl(`x${i}`))).toHaveLength(3);
    expect((await coverage()).phones).toBe(20); // waiting a minute is not a failure of the phone
  });
});

describe('CK-409b a retry that was held back is not an attempt (IMP-357)', () => {
  it('FR-409 NFR-406: four alerts to 60 phones all arrive, each phone once, over the next sweeps', async () => {
    const { to, run, s, ownerId } = await world([
      ['A', '07:00'],
      ['B', '07:15'],
      ['C', '07:30'],
      ['D', '08:00'],
    ]);
    await addPhones(ownerId, 59);
    // 4 alerts x (60 phones + the group) = 244 calls, 45 a sweep: the last alert waits through
    // more than 3 sweeps without one call of its own.
    for (let m = 0; m < 9; m++) {
      to(`08:0${m}`);
      await run();
    }
    const rows = await env.DB.prepare(
      'SELECT delivered_at, pending, attempts FROM alert_sent',
    ).all<{ delivered_at: string | null; pending: string | null; attempts: number }>();
    expect(rows.results).toHaveLength(4);
    expect(rows.results.filter((r) => !r.delivered_at || r.pending)).toEqual([]);
    expect(s.tg).toHaveLength(4);
    for (let i = 0; i < 59; i++)
      expect(s.push.filter((u) => u === phoneUrl(`x${i}`))).toHaveLength(4);
  });
});

describe('CK-616 phones that stopped getting alerts (IMP-244)', () => {
  /** Alerts at the dose time and each stage after it, with a retry a minute later. */
  const STAGES = ['08:00', '08:30', '08:45', '09:00', '09:15'];

  it('007 FR-616: a phone that failed 5 alerts in a row is shown as not receiving', async () => {
    const { to, run, s, coverage, token } = await world();
    const sara = new Phone('203.0.113.20');
    await joinAs(sara, token, { newName: 'Sara' });
    await sara.req('POST', '/api/alerts/push/subscribe', { endpoint: phoneUrl(2), keys });
    s.down.add(phoneUrl(2));
    for (const [i, m] of STAGES.entries()) {
      to(m);
      await run();
      to(`${m.slice(0, 4)}${Number(m[4]) + 1}`); // the retry fails too, and is not counted
      await run();
      expect((await coverage()).phones).toBe(i < 4 ? 2 : 1);
    }
    const c = await coverage();
    expect(c.people).toBe(1);
    expect(c.who).toEqual([
      {
        name: 'Omar',
        phones: 1,
        devices: [{ lastSentAt: '2026-12-06T04:15:00.000Z', notReceiving: false }],
      },
      { name: 'Sara', phones: 0, devices: [{ lastSentAt: null, notReceiving: true }] },
    ]);
    // Opening Alerts sends the same subscription again (FR-610): that alone proves nothing.
    await sara.req('POST', '/api/alerts/push/subscribe', { endpoint: phoneUrl(2), keys });
    expect((await coverage()).phones).toBe(1);
    // Turned off and on again: new keys, a new start.
    await sara.req('POST', '/api/alerts/push/subscribe', {
      endpoint: phoneUrl(2),
      keys: { ...keys, auth: 'AAAAAAAAAAAAAAAAAAAAAA' },
    });
    expect((await coverage()).phones).toBe(2);
  });

  it('007 FR-616: a success resets the count; a phone not receiving is still tried', async () => {
    const { to, run, s, coverage } = await world();
    s.down.add(phoneUrl(1));
    for (const m of STAGES) {
      to(m);
      await run();
    }
    expect((await coverage()).phones).toBe(0);
    s.down.clear();
    to('09:30');
    expect(await run()).toMatchObject({ push: 1 });
    expect((await coverage()).phones).toBe(1);
  });
});

describe('CK-340 the BP limit alert is as sure as a dose alert (IMP-245)', () => {
  async function limited() {
    const w = await world([]);
    await w.owner.req('POST', '/api/alerts/bp-limit', { systolic: 180, diastolic: 120 });
    const save = (systolic: number) =>
      w.owner.req('POST', '/api/measurements', { kind: 'bp', systolic, diastolic: 90 });
    const edit = (id: string, systolic: number, takenAt?: string) =>
      w.owner.req('PUT', `/api/measurements/${id}`, {
        kind: 'bp',
        systolic,
        diastolic: 90,
        takenAt,
      });
    /** Every claimed BP alert has an outcome. */
    const settled = () =>
      vi.waitFor(async () => {
        const n = await env.DB.prepare(
          `SELECT COUNT(*) AS n FROM alert_sent WHERE key = 'bp' AND pending = '["all"]'`,
        ).first<number>('n');
        expect(n).toBe(0);
      });
    return { ...w, save, edit, settled };
  }

  it('004 FR-340: editing a recent reading to over the limit alerts once', async () => {
    const { save, edit, settled, s } = await limited();
    const a = (await save(150)).body.id;
    const b = (await edit(a, 185)).body.id;
    await settled();
    expect(s.tg).toHaveLength(1);
    expect(s.tg[0]).toContain("Dad's blood pressure was recorded as 185/90 by Omar at 7:00 AM.");
    expect(s.push).toHaveLength(1);
    // Still over: already told, however often it is edited.
    const c = (await edit(b, 190)).body.id;
    const d = (await edit(c, 191)).body.id;
    await settled();
    expect(s.tg).toHaveLength(1);
    // Corrected to under, then over again: news again.
    const e = (await edit(d, 140)).body.id;
    await edit(e, 200);
    await settled();
    expect(s.tg).toHaveLength(2);
  });

  it('004 FR-340/FR-345: an edit of a reading from long ago tells nobody', async () => {
    const { save, edit, s } = await limited();
    const a = (await save(150)).body.id;
    const old = new Date(START - 6 * 60 * MIN - MIN).toISOString();
    expect((await edit(a, 185, old)).status).toBe(200);
    expect(await row('bp')).toBeNull();
    expect(s.tg).toEqual([]);
  });

  it('004 FR-340: the BP alert is retried after a Telegram failure', async () => {
    const { save, settled, s, to, run } = await limited();
    s.telegram = 500;
    expect((await save(185)).status).toBe(201);
    await settled();
    expect(await row('bp')).toMatchObject({ pending: '["telegram"]', delivered_at: null });
    s.telegram = 'ok';
    to('07:01');
    expect(await run()).toMatchObject({ open: 0, retried: 1, telegram: 1, push: 0 });
    expect(s.tg[0]).toContain('recorded as 185/90 by Omar at 7:00 AM');
    to('07:02');
    expect(await run()).toMatchObject({ retried: 0 });
    expect([s.tg.length, s.push.length]).toEqual([1, 1]);
  });

  it('004 FR-340: a reading removed meanwhile is not alerted by the retry', async () => {
    const { save, settled, s, to, run, owner } = await limited();
    s.telegram = 500;
    const id = (await save(185)).body.id;
    await settled();
    s.telegram = 'ok';
    expect((await owner.req('DELETE', `/api/measurements/${id}`)).status).toBe(200);
    to('07:01');
    await run();
    expect(s.tg).toEqual([]);
    expect(await row('bp')).toMatchObject({ pending: null, delivered_at: null });
  });
});

describe('CK-N502 the bot token stays secret (IMP-249)', () => {
  it('006 NFR-502/NFR-003: an error naming the URL never stores the bot token', async () => {
    const { to, run, owner } = await world();
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    setOutbound(async (url) => {
      throw new Error(`fetch failed: ${url}`);
    });
    try {
      to('08:00');
      await run();
      const s = await owner.req('GET', '/api/alerts/settings');
      expect(s.body.telegram.lastError).toContain('api.telegram.org/bot***/sendMessage');
      const groups = await owner.req('GET', '/api/alerts/telegram/groups');
      expect(groups.status).toBe(500);
      const stored = JSON.stringify([
        (await env.DB.prepare('SELECT * FROM circle').all()).results,
        (await env.DB.prepare('SELECT * FROM alert_sent').all()).results,
      ]);
      for (const text of [s.text, groups.text, stored, JSON.stringify(logged.mock.calls)])
        expect(text).not.toContain('test-telegram-token');
      expect(JSON.stringify(logged.mock.calls)).toContain('bot***');
    } finally {
      logged.mockRestore();
    }
  });
});
