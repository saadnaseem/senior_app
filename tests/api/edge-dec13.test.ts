// Edge cases for the 2026-12-13 features: evening summary (006 FR-506 to FR-509), on time
// (003 FR-275), Give all (003 FR-276) and as-needed medicines (013).
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { asNeededCheck } from '../../src/shared/asNeeded';
import type { LogItem } from '../../src/shared/measurements';
import { SUMMARY_MAX, summaryText } from '../../src/shared/summary';
import { setOutbound } from '../../src/worker/lib/outbound';
import { sendSummary } from '../../src/worker/lib/summary';
import { MIN, Phone, freezeClock, joinAs, setupCircle } from './helpers';

const H = 60 * MIN;
// 07:00 in Karachi (UTC+5) on 6 Dec.
const START = Date.parse('2026-12-06T02:00:00Z');
const at = (hhmm: string, day = 0) => {
  const [h, m] = hhmm.split(':').map(Number);
  return START + day * 24 * H + ((h! - 7) * 60 + m!) * MIN;
};
const iso = (ms: number) => new Date(ms).toISOString();

function telegram() {
  const sent: string[] = [];
  setOutbound(async (url, init) => {
    if (url.includes('/sendMessage')) sent.push(JSON.parse(String(init?.body)).text as string);
    return Response.json({ ok: true });
  });
  return sent;
}

async function circle() {
  const advance = freezeClock(START);
  const c = await setupCircle();
  const sent = telegram();
  await c.owner.req('POST', '/api/alerts/telegram', { chatId: '-1001', chatTitle: 'Family' });
  sent.length = 0;
  const add = (b: object) => c.owner.req('POST', '/api/schedule', b).then((r) => r.body);
  return { ...c, advance, sent, add };
}

describe('evening summary edge cases', () => {
  it('FR-506: moving the hour after it was sent does not send it again that day', async () => {
    const { owner, sent } = await circle();
    expect(await sendSummary(env, at('21:00'))).toBe('sent');
    await owner.req('POST', '/api/alerts/summary', { hour: 22 });
    expect(await sendSummary(env, at('22:00'))).toBe('done');
    expect(sent).toHaveLength(1);
  });

  it('FR-506: an hour set later in the evening still sends inside its window', async () => {
    const { owner, sent } = await circle();
    await owner.req('POST', '/api/alerts/summary', { hour: 23 });
    expect(await sendSummary(env, at('21:00'))).toBe('not-yet');
    expect(await sendSummary(env, at('23:59'))).toBe('sent');
    expect(sent).toHaveLength(1);
  });

  it('FR-507: a BP check reading is counted once; a skip with no reason has no brackets', async () => {
    const { owner, add, sent, advance } = await circle();
    const bp = await add({ kind: 'bp', name: 'BP check', times: ['08:00'] });
    const med = await add({ kind: 'medicine', name: 'Pills', times: ['09:00'] });
    advance(at('09:30') - START);
    await owner.req('POST', '/api/measurements', {
      kind: 'bp',
      systolic: 130,
      diastolic: 80,
      dose: { itemId: bp.id, at: iso(at('08:00')) },
    });
    await owner.req('POST', '/api/doses', {
      itemId: med.id,
      at: iso(at('09:00')),
      status: 'skipped',
    });
    await sendSummary(env, at('21:00'));
    const lines = sent[0]!.split('\n');
    expect(lines).toContain('BP: 130/80 at 9:30 AM');
    expect(lines).toContain('Skipped: Pills 9:00 AM');
    expect(lines).toContain('Doses: 1 of 2 given · 1 skipped');
  });

  it("FR-507: a very long day stays under Telegram's 4,096 characters and keeps the link", () => {
    const entries = Array.from({ length: 400 }, (_, i) => ({
      id: String(i),
      kind: 'custom' as const,
      systolic: null,
      diastolic: null,
      pulse: null,
      volumeMl: null,
      takenAt: iso(at('08:00') + i * MIN),
      by: 'Omar',
      value: i,
      unit: 'glasses',
    }));
    const logs: LogItem[] = Array.from({ length: 5 }, (_, n) => ({
      itemId: `i${n}`,
      name: `Water ${n}`,
      unit: 'glasses',
      entries,
    }));
    const text = summaryText({
      recipientName: 'Dad',
      date: '2026-12-06',
      zone: 'Asia/Karachi',
      now: at('21:00'),
      doses: [],
      bp: [],
      urine: [],
      urineTotalMl: 0,
      logs,
      appUrl: 'https://example.test',
    });
    expect(text.length).toBeLessThanOrEqual(SUMMARY_MAX);
    expect(text).toContain('… more in the app');
    expect(text.endsWith('https://example.test/')).toBe(true);
  });
});

describe('on time and Give all edge cases', () => {
  it('FR-275: a dose given after midnight can be put back at its time yesterday', async () => {
    const { owner, add, advance } = await circle();
    const night = await add({ kind: 'medicine', name: 'Night pills', times: ['23:00'] });
    advance(at('00:30', 1) - START);
    const g = await owner.req('POST', '/api/doses', {
      itemId: night.id,
      at: iso(at('23:00')),
      status: 'given',
    });
    expect(g.status).toBe(201);
    const fix = await owner.req('POST', `/api/doses/${g.body.record.id}/time`, {
      givenAt: iso(at('23:00')),
    });
    expect(fix.status).toBe(200);
    expect(fix.body.record.givenAt).toBe(iso(at('23:00')));
  });

  it('FR-276: up to 30 doses at one time can be given together', async () => {
    const { owner, add, advance } = await circle();
    const ids: string[] = [];
    for (let i = 0; i < 25; i++)
      ids.push((await add({ kind: 'medicine', name: `Pill ${i}`, times: ['08:00'] })).id);
    advance(at('08:05') - START);
    const r = await owner.req('POST', '/api/doses/all', {
      doses: ids.map((itemId) => ({ itemId, at: iso(at('08:00')) })),
    });
    expect(r.status).toBe(201);
    expect(r.body.doses).toHaveLength(25);
  });

  it('FR-276: a dose I already marked is reported, not marked twice; one dose alone is refused', async () => {
    const { owner, add, advance } = await circle();
    const a = await add({ kind: 'medicine', name: 'A', times: ['08:00'] });
    const b = await add({ kind: 'medicine', name: 'B', times: ['08:00'] });
    advance(at('08:05') - START);
    await owner.req('POST', '/api/doses', {
      itemId: a.id,
      at: iso(at('08:00')),
      status: 'skipped',
    });
    const r = await owner.req('POST', '/api/doses/all', {
      doses: [a, b].map((i) => ({ itemId: i.id, at: iso(at('08:00')) })),
    });
    expect(r.status).toBe(201);
    expect(r.body.alreadyMarked).toEqual([
      { itemId: a.id, name: 'A', hhmm: '08:00', by: 'Omar', status: 'skipped' },
    ]);
    const one = await owner.req('POST', '/api/doses/all', {
      doses: [{ itemId: b.id, at: iso(at('08:00')) }],
    });
    expect(one.status).toBe(400);
  });

  it('FR-276: a stranger with no session is refused', async () => {
    await circle();
    const r = await new Phone('198.51.100.9').req('POST', '/api/doses/all', {
      doses: [
        { itemId: 'x', at: iso(at('08:00')) },
        { itemId: 'y', at: iso(at('08:00')) },
      ],
    });
    expect(r.status).toBe(401);
  });
});

describe('as-needed edge cases', () => {
  const prn = (
    add: (b: object) => Promise<{ id: string }>,
    gapHours: number | null,
    maxPerDay: number | null,
  ) => add({ kind: 'medicine', name: 'Paracetamol', times: [], asNeeded: { gapHours, maxPerDay } });
  const give = (p: Phone, itemId: string, extra: object = {}) =>
    p.req('POST', '/api/measurements', { kind: 'custom', itemId, value: null, ...extra });

  it('FR-1305: exactly the gap later is fine; one minute less asks', async () => {
    const { owner, add, advance } = await circle();
    const item = await prn(add, 4, null);
    advance(H);
    await give(owner, item.id);
    advance(4 * H - MIN);
    expect((await give(owner, item.id)).status).toBe(409);
    advance(MIN);
    expect((await give(owner, item.id)).status).toBe(201);
  });

  it('FR-1305: the daily limit counts the care day, not the last 24 hours', async () => {
    const { owner, add, advance } = await circle();
    const item = await prn(add, null, 2);
    advance(at('20:00') - START);
    await give(owner, item.id);
    advance(2 * H); // 10 PM
    await give(owner, item.id);
    advance(4 * H); // 2 AM, a new care day
    expect((await give(owner, item.id)).status).toBe(201);
  });

  it('FR-1306: confirmed always saves, even past the limit', async () => {
    const { owner, add, advance } = await circle();
    const item = await prn(add, 6, 1);
    advance(H);
    await give(owner, item.id);
    expect((await give(owner, item.id, { confirmed: true })).status).toBe(201);
    expect((await give(owner, item.id, { confirmed: true })).status).toBe(201);
  });

  it('FR-1304: after it is stopped, its doses stay and read as a medicine; no Given card', async () => {
    const { owner, add, advance } = await circle();
    const item = (await prn(add, null, null)) as { id: string; version: number };
    advance(H);
    await give(owner, item.id);
    await owner.req('DELETE', `/api/schedule/${item.id}`, { version: item.version });
    const l = ((await owner.req('GET', '/api/today')).body.logs as LogItem[]).find(
      (x) => x.itemId === item.id,
    )!;
    expect(l.medicine).toBe(true);
    expect(l.asNeeded).toBeUndefined();
    expect(l.entries).toHaveLength(1);
    expect((await give(owner, item.id)).status).toBe(404);
  });

  it('FR-1301: the doctor report lists it on the schedule with its limits', async () => {
    const { owner, add, advance } = await circle();
    await prn(add, 4, 4);
    advance(H);
    const rep = (await owner.req('GET', '/api/report?from=2026-12-06&to=2026-12-06')).body;
    expect(rep.schedule).toContainEqual(
      expect.objectContaining({
        name: 'Paracetamol',
        times: [],
        asNeeded: { gapHours: 4, maxPerDay: 4 },
      }),
    );
  });

  it('FR-1305: a dose given by another person shows their name in the check', async () => {
    const { owner, token, add, advance } = await circle();
    const item = await prn(add, 4, null);
    const ayesha = new Phone('203.0.113.2');
    await joinAs(ayesha, token, { newName: 'Ayesha' });
    advance(H);
    await give(ayesha, item.id);
    advance(H);
    const r = await give(owner, item.id);
    expect(r.body.error.message).toContain('Ayesha gave it at 8:00 AM');
  });

  it('asNeededCheck: no doses, nothing to ask', () => {
    expect(asNeededCheck({ gapHours: 4, maxPerDay: 1 }, [], Date.now(), () => true)).toBeNull();
  });
});
