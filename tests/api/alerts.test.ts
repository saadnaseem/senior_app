import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { sweep } from '../../src/worker/lib/alerts';
import { setOutbound } from '../../src/worker/lib/outbound';
import { Phone, freezeClock, joinAs, setupCircle } from './helpers';

const MIN = 60_000;
// Test push subscription keys (a real P-256 point + 16-byte secret, base64url).
const P256DH =
  'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM';
const AUTH = 'tBHItJI5svbpez7KI4CCXg';

interface Call {
  url: string;
  body: string;
}

function standIn(status = 200) {
  const calls: Call[] = [];
  setOutbound(async (url, init) => {
    calls.push({
      url,
      body: init?.body instanceof Uint8Array ? '<encrypted>' : String(init?.body ?? ''),
    });
    if (url.includes('api.telegram.org') && url.endsWith('/getUpdates')) {
      return Response.json({
        ok: true,
        result: [
          { message: { chat: { id: -1001234, type: 'supergroup', title: 'Dad care' } } },
          { message: { chat: { id: 42, type: 'private' } } },
        ],
      });
    }
    if (url.includes('api.telegram.org')) return Response.json({ ok: status === 200 }, { status });
    return new Response(null, { status: status === 200 ? 201 : status });
  });
  return calls;
}
const telegram = (calls: Call[]) => calls.filter((c) => c.url.includes('/sendMessage'));
const pushes = (calls: Call[]) => calls.filter((c) => c.url.startsWith('https://push.example'));

async function circle() {
  // 07:00 in Karachi; insulin at 08:00.
  const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z'));
  const c = await setupCircle();
  const item = (
    await c.owner.req('POST', '/api/schedule', {
      kind: 'insulin',
      name: 'Insulin',
      times: ['08:00'],
    })
  ).body;
  const ayesha = new Phone('203.0.113.2');
  await joinAs(ayesha, c.token, { newName: 'Ayesha' });
  const calls = standIn();
  await c.owner.req('POST', '/api/alerts/telegram', { chatId: '-1001234', chatTitle: 'Dad care' });
  for (const [phone, n] of [
    [c.owner, 1],
    [ayesha, 2],
  ] as const) {
    await phone.req('POST', '/api/alerts/push/subscribe', {
      endpoint: `https://push.example/sub/${n}`,
      keys: { p256dh: P256DH, auth: AUTH },
    });
  }
  calls.length = 0;
  const dose = async () => (await c.owner.req('GET', '/api/today')).body.doses[0];
  const run = () => sweep(env, Date.parse('2026-12-06T02:00:00Z') + elapsed.ms);
  const elapsed = { ms: 0 };
  const to = (min: number) => {
    advance(min * MIN - elapsed.ms);
    elapsed.ms = min * MIN;
  };
  return { ...c, item, ayesha, calls, dose, run, to };
}

describe('CK-52 sweep: remind, escalate, repeat, stop', () => {
  it('FR-401/FR-402/FR-404: reminder at the time, family alert at +30, quiet once given', async () => {
    const { calls, run, to, owner, item, dose } = await circle();
    to(59);
    expect((await run()).sent).toBe(0);
    to(60); // 08:00
    expect(await run()).toMatchObject({ sent: 1, telegram: 1, push: 2 });
    expect(telegram(calls)[0]!.body).toContain('Dad: Insulin 8:00 AM is due now.');
    expect(telegram(calls)[0]!.body).toContain('https://care.test/');
    to(61);
    expect((await run()).sent).toBe(0); // no repeat inside a stage
    to(90);
    await run();
    expect(telegram(calls)[1]!.body).toContain('is overdue and nobody has marked it');
    // Given: nothing more.
    await owner.req('POST', '/api/doses', {
      itemId: item.id,
      at: (await dose()).at,
      status: 'given',
    });
    to(105);
    expect((await run()).sent).toBe(0);
  });

  it('012 FR-1102/FR-1103: a timed Other item reminds like a medicine; its entry quiets it; untimed never rings', async () => {
    const { calls, run, to, owner, item, dose } = await circle();
    const sugar = (
      await owner.req('POST', '/api/schedule', {
        kind: 'custom',
        name: 'Blood sugar',
        unit: 'mg/dL',
        times: ['08:30'],
      })
    ).body;
    await owner.req('POST', '/api/schedule', { kind: 'custom', name: 'Water', times: [] });
    to(60);
    await owner.req('POST', '/api/doses', {
      itemId: item.id,
      at: (await dose()).at,
      status: 'given',
    });
    calls.length = 0;
    to(90); // 08:30
    expect(await run()).toMatchObject({ sent: 1, telegram: 1 });
    expect(telegram(calls)[0]!.body).toContain('Dad: Blood sugar 8:30 AM is due now.');
    const sugarDose = (await owner.req('GET', '/api/today')).body.doses.find(
      (d: { itemId: string }) => d.itemId === sugar.id,
    );
    await owner.req('POST', '/api/measurements', {
      kind: 'custom',
      itemId: sugar.id,
      value: 120,
      dose: { itemId: sugar.id, at: sugarDose.at },
    });
    for (const m of [120, 150, 240, 600]) {
      to(m);
      expect((await run()).sent).toBe(0);
    }
  });

  it('FR-402: repeats every 15 min, stops after 2 hours', async () => {
    const { run, to, calls } = await circle();
    const sends: number[] = [];
    for (let m = 60; m <= 200; m += 5) {
      to(m);
      if ((await run()).sent) sends.push(m - 60);
    }
    expect(sends).toEqual([0, 30, 45, 60, 75, 90, 105, 120]);
    expect(telegram(calls)).toHaveLength(8);
  });

  it('FR-405: two sweeps at once send one alert', async () => {
    const { run, to, calls } = await circle();
    to(60);
    await Promise.all([run(), run()]);
    expect(telegram(calls)).toHaveLength(1);
  });

  it('FR-406: snooze pauses alerts for everyone, then rings once when it ends', async () => {
    const { run, to, calls, ayesha, item, dose, owner } = await circle();
    to(60);
    await run();
    to(62);
    const s = await ayesha.req('POST', '/api/alerts/snooze', {
      itemId: item.id,
      at: (await dose()).at,
    });
    expect(s.status).toBe(200);
    expect(s.body).toEqual({ until: '2026-12-06T03:12:00.000Z', by: 'Ayesha' });
    expect((await dose()).snooze).toEqual({ until: '2026-12-06T03:12:00.000Z', by: 'Ayesha' });
    to(71);
    expect((await run()).sent).toBe(0);
    to(72);
    await run();
    expect(telegram(calls).at(-1)!.body).toContain('still not marked (Ayesha snoozed it)');
    expect((await owner.req('GET', '/api/today')).body.doses[0].snooze).toBeNull();
    to(90);
    expect((await run()).sent).toBe(1); // the +30 family alert still comes
  });

  it('FR-406: snooze is refused before the time and after the dose is marked', async () => {
    const { owner, item, dose, to } = await circle();
    to(50);
    const early = await owner.req('POST', '/api/alerts/snooze', {
      itemId: item.id,
      at: (await dose()).at,
    });
    expect(early.body.error.code).toBe('not_ringing');
    to(60);
    await owner.req('POST', '/api/doses', {
      itemId: item.id,
      at: (await dose()).at,
      status: 'given',
    });
    const late = await owner.req('POST', '/api/alerts/snooze', {
      itemId: item.id,
      at: (await dose()).at,
    });
    expect(late.body.error.code).toBe('dose_closed');
  });

  it('FR-407: End stops pushes to my phone only; Telegram and others still get it; dose stays open', async () => {
    const { run, to, calls, ayesha, item, dose } = await circle();
    to(60);
    await run();
    calls.length = 0;
    expect(
      (await ayesha.req('POST', '/api/alerts/end', { itemId: item.id, at: (await dose()).at }))
        .status,
    ).toBe(200);
    expect((await ayesha.req('GET', '/api/today')).body.doses[0]).toMatchObject({
      muted: true,
      state: 'due',
    });
    to(90);
    await run();
    expect(pushes(calls).map((c) => c.url)).toEqual(['https://push.example/sub/1']);
    expect(telegram(calls)).toHaveLength(1);
  });

  it('FR-605: a subscription the push service says is gone is dropped', async () => {
    const { run, to } = await circle();
    setOutbound(async (url) =>
      url.startsWith('https://push.example')
        ? new Response(null, { status: 410 })
        : Response.json({ ok: true }),
    );
    to(60);
    expect((await run()).pushGone).toBe(2);
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM push_subscription').first<{
      n: number;
    }>();
    expect(n?.n).toBe(0);
  });

  it('FR-503: a Telegram failure is recorded and shown; the sweep carries on', async () => {
    const { run, to, owner } = await circle();
    standIn(500);
    to(60);
    const r = await run();
    expect(r.failures).toBe(3); // Telegram plus both phones (the stand-in fails every send)
    expect(r.push).toBe(0);
    const s = await owner.req('GET', '/api/alerts/settings');
    expect(s.body.telegram.lastError).toContain('HTTP 500');
  });
});

describe('CK-53 alert settings', () => {
  it('FR-501/FR-502: find the group, connect it, test message sent; private chats ignored', async () => {
    freezeClock();
    const { owner } = await setupCircle();
    const calls = standIn();
    const g = await owner.req('GET', '/api/alerts/telegram/groups');
    expect(g.body).toEqual([{ id: '-1001234', title: 'Dad care' }]);
    const r = await owner.req('POST', '/api/alerts/telegram', {
      chatId: '-1001234',
      chatTitle: 'Dad care',
    });
    expect(r.body).toEqual({ ok: true, error: null });
    expect(telegram(calls)[0]!.body).toContain('seniorApp is connected');
    const s = await owner.req('GET', '/api/alerts/settings');
    expect(s.body.telegram).toEqual({ botReady: true, chatTitle: 'Dad care', lastError: null });
    expect(s.body.push.publicKey).toMatch(/^B[A-Za-z0-9_-]{86}$/);
  });

  it("FR-502: the connect test goes to the group only, not to members' phones", async () => {
    freezeClock();
    const { owner } = await setupCircle();
    const calls = standIn();
    await owner.req('POST', '/api/alerts/push/subscribe', {
      endpoint: 'https://push.example/sub/1',
      keys: { p256dh: P256DH, auth: AUTH },
    });
    calls.length = 0;
    await owner.req('POST', '/api/alerts/telegram', { chatId: '-1001234', chatTitle: 'Dad care' });
    expect(telegram(calls)).toHaveLength(1);
    expect(pushes(calls)).toEqual([]);
  });

  it('FR-504: only admins connect Telegram', async () => {
    freezeClock();
    const { token } = await setupCircle();
    const ayesha = new Phone('203.0.113.2');
    await joinAs(ayesha, token, { newName: 'Ayesha' });
    standIn();
    expect(
      (await ayesha.req('POST', '/api/alerts/telegram', { chatId: '-1', chatTitle: 'x' })).status,
    ).toBe(403);
    expect((await ayesha.req('GET', '/api/alerts/telegram/groups')).status).toBe(403);
  });

  it('FR-603: test alert goes to my phones only', async () => {
    freezeClock();
    const { owner, token } = await setupCircle();
    const ayesha = new Phone('203.0.113.2');
    await joinAs(ayesha, token, { newName: 'Ayesha' });
    const calls = standIn();
    for (const [p, n] of [
      [owner, 1],
      [ayesha, 2],
    ] as const) {
      await p.req('POST', '/api/alerts/push/subscribe', {
        endpoint: `https://push.example/sub/${n}`,
        keys: { p256dh: P256DH, auth: AUTH },
      });
    }
    const r = await ayesha.req('POST', '/api/alerts/push/test');
    expect(r.body).toEqual({ sent: 1, failed: 0 });
    expect(pushes(calls).map((c) => c.url)).toEqual(['https://push.example/sub/2']);
    expect(telegram(calls)).toHaveLength(0);
  });

  it('FR-601: subscribe needs https and real-looking keys; unsubscribe removes it', async () => {
    freezeClock();
    const { owner } = await setupCircle();
    expect(
      (
        await owner.req('POST', '/api/alerts/push/subscribe', {
          endpoint: 'http://x',
          keys: { p256dh: P256DH, auth: AUTH },
        })
      ).status,
    ).toBe(400);
    const ep = 'https://push.example/sub/9';
    await owner.req('POST', '/api/alerts/push/subscribe', {
      endpoint: ep,
      keys: { p256dh: P256DH, auth: AUTH },
    });
    expect((await owner.req('GET', '/api/alerts/settings')).body.push.myDevices).toBe(1);
    await owner.req('POST', '/api/alerts/push/unsubscribe', { endpoint: ep });
    expect((await owner.req('GET', '/api/alerts/settings')).body.push.myDevices).toBe(0);
  });
});
