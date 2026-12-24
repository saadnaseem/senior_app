// IMP-294: the 25-hour day. In New York the clocks go back at 2:00 AM on 1 November 2026, so
// 1:00 AM to 1:59 AM comes twice (EDT, UTC-4, then EST, UTC-5).
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { sweep } from '../../src/worker/lib/alerts';
import { sendSummary } from '../../src/worker/lib/summary';
import { setOutbound } from '../../src/worker/lib/outbound';
import { MIN, Phone, SETUP, freezeClock } from './helpers';

const START = Date.parse('2026-10-31T16:00:00Z'); // noon on Saturday 31 October
const z = (iso: string) => Date.parse(iso);
const DAY = '2026-11-01';

async function newYork() {
  const advance = freezeClock(START);
  let t = START;
  const owner = new Phone();
  await owner.req('POST', '/api/setup', { ...SETUP, timeZone: 'America/New_York' });
  const sent: { at: string; text: string }[] = [];
  setOutbound(async (url, init) => {
    if (url.includes('/sendMessage'))
      sent.push({
        at: new Date(t).toISOString().slice(0, 16) + 'Z',
        text: JSON.parse(String(init?.body)).text as string,
      });
    return Response.json({ ok: true });
  });
  await owner.req('POST', '/api/alerts/telegram', { chatId: '-1001234', chatTitle: 'Dad care' });
  sent.length = 0;
  const to = (iso: string) => {
    advance(z(iso) - t);
    t = z(iso);
  };
  const add = async (b: object) => (await owner.req('POST', '/api/schedule', b)).body;
  const today = async () => (await owner.req('GET', '/api/today')).body;
  return { owner, sent, to, add, today };
}

describe('CK-294 the 25-hour day', () => {
  it('FR-113: a 1:30 AM dose comes once, at the first 1:30; the day’s later doses keep their clock time', async () => {
    const { owner, add, to, today } = await newYork();
    await add({ kind: 'medicine', name: 'Pills', times: ['01:30', '08:00', '23:30'] });
    to('2026-11-01T04:00:00Z'); // midnight
    const body = await today();
    expect(body.date).toBe(DAY);
    expect(body.doses.map((d: { hhmm: string; at: string }) => [d.hhmm, d.at])).toEqual([
      ['01:30', '2026-11-01T05:30:00.000Z'],
      ['08:00', '2026-11-01T13:00:00.000Z'],
      ['23:30', '2026-11-02T04:30:00.000Z'],
    ]);
    // The day's last minute is 25 hours on, still the same day; then it is Monday.
    to('2026-11-02T04:59:00Z');
    expect((await today()).date).toBe(DAY);
    to('2026-11-02T05:00:00Z');
    expect((await today()).date).toBe('2026-11-02');
    const days = (await owner.req('GET', '/api/history')).body.days;
    // 23:30 is only "not marked" once it is 30 minutes late: at this very minute.
    expect(days[1]).toMatchObject({ date: DAY, total: 3, given: 0, notMarked: 3 });
  });

  it('FR-401 to FR-403: a 1:30 AM dose rings once through both 1:30s, and 8:00 AM rings at 8:00', async () => {
    const { add, to, sent } = await newYork();
    await add({ kind: 'medicine', name: 'Night pills', times: ['01:30'] });
    await add({ kind: 'medicine', name: 'Morning pills', times: ['08:00'] });
    for (let t = z('2026-11-01T05:00:00Z'); t <= z('2026-11-01T13:00:00Z'); t += MIN) {
      to(new Date(t).toISOString());
      await sweep(env);
    }
    const [night, morning] = ['Night', 'Morning'].map((n) =>
      sent.filter((s) => s.text.includes(n)),
    );
    expect(night!.map((s) => s.at.slice(11))).toEqual([
      '05:30Z',
      '06:00Z',
      '06:15Z',
      '06:30Z',
      '06:45Z',
      '07:00Z',
      '07:15Z',
      '07:30Z',
    ]);
    // The second 1:30 AM is 60 minutes late, not a new reminder.
    expect(night!.filter((s) => s.text.includes('is due now'))).toHaveLength(1);
    expect(night![3]!.text).toContain('60 min late');
    expect(morning!.map((s) => s.at)).toEqual(['2026-11-01T13:00Z']);
  });

  it('FR-506: the summary goes at 9 PM on the new clock, once, with the whole day in it', async () => {
    const { owner, add, to, today, sent } = await newYork();
    await add({ kind: 'medicine', name: 'Pills', times: ['00:30', '20:00'] });
    to('2026-11-01T04:35:00Z');
    const first = (await today()).doses[0];
    await owner.req('POST', '/api/doses', { itemId: first.itemId, at: first.at, status: 'given' });
    // 9 PM by the old clock is 8 PM now.
    expect(await sendSummary(env, z('2026-11-02T01:00:00Z'))).toBe('not-yet');
    expect(await sendSummary(env, z('2026-11-02T01:59:00Z'))).toBe('not-yet');
    expect(await sendSummary(env, z('2026-11-02T02:00:00Z'))).toBe('sent');
    expect(await sendSummary(env, z('2026-11-02T02:59:00Z'))).toBe('done');
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('Sun 1 Nov');
    expect(sent[0]!.text).toContain('Doses: 1 of 2 given');
    expect(sent[0]!.text).toContain('Not marked: Pills 8:00 PM');
    // Monday's goes 24 hours later.
    expect(await sendSummary(env, z('2026-11-03T02:00:00Z'))).toBe('sent');
  });

  it('FR-1303, FR-1305, FR-1306: an as-needed dose from the day’s first hour still counts in its last', async () => {
    const { owner, add, to, today } = await newYork();
    const item = await add({
      kind: 'medicine',
      name: 'Paracetamol',
      times: [],
      asNeeded: { gapHours: 4, maxPerDay: 1 },
    });
    const give = () =>
      owner.req('POST', '/api/measurements', { kind: 'custom', itemId: item.id, value: null });
    to('2026-11-01T04:10:00Z'); // 12:10 AM
    expect((await give()).status).toBe(201);
    to('2026-11-02T04:50:00Z'); // 11:50 PM: 24 hours 40 minutes later, the same day
    const log = (await today()).logs[0];
    expect(log.asNeeded.recent.map((g: { takenAt: string }) => g.takenAt)).toEqual([
      '2026-11-01T04:10:00.000Z',
    ]);
    const again = await give();
    expect(again.status).toBe(409);
    expect(again.body.error.message).toContain(
      'It has been given once today; the limit is 1 a day.',
    );
    to('2026-11-02T05:05:00Z'); // 12:05 AM on Monday: a new day, more than 4 hours on
    expect((await give()).status).toBe(201);
  });

  it('FR-1306: a picked time in the day’s first hour is checked against a dose in its last', async () => {
    const { owner, add, to } = await newYork();
    const item = await add({
      kind: 'medicine',
      name: 'Paracetamol',
      times: [],
      asNeeded: { gapHours: 4, maxPerDay: 1 },
    });
    const give = (takenAt?: string) =>
      owner.req('POST', '/api/measurements', {
        kind: 'custom',
        itemId: item.id,
        value: null,
        takenAt,
      });
    to('2026-11-02T04:50:00Z'); // 11:50 PM
    expect((await give()).status).toBe(201);
    expect((await give('2026-11-01T04:10:00.000Z')).status).toBe(409);
  });

  it('FR-1303: on a 24-hour day only the last 24 hours are looked at', async () => {
    const { owner, add, to, today } = await newYork();
    const item = await add({
      kind: 'medicine',
      name: 'Paracetamol',
      times: [],
      asNeeded: { gapHours: null, maxPerDay: null },
    });
    to('2026-11-04T17:00:00Z'); // noon
    await owner.req('POST', '/api/measurements', { kind: 'custom', itemId: item.id, value: null });
    const recent = async () => (await today()).logs[0].asNeeded.recent.length;
    to('2026-11-05T17:00:00Z');
    expect(await recent()).toBe(1);
    to('2026-11-05T17:01:00Z');
    expect(await recent()).toBe(0);
  });
});
