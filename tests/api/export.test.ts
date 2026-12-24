import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import { exportFiles, mergeExports, type ExportBody } from '../../src/shared/export';
import { parseCsv } from '../support/files';
import { DAY, MIN, Phone, freezeClock, joinAs, setupCircle } from './helpers';

// Dad is in Asia/Karachi (UTC+5). The chart starts 6 Dec at 07:00 there (02:00Z).
const START = Date.parse('2026-12-06T02:00:00Z');

async function chart() {
  const advance = freezeClock(START);
  const c = await setupCircle();
  const item = (
    await c.owner.req('POST', '/api/schedule', {
      kind: 'insulin',
      name: 'Insulin',
      times: ['08:00', '20:00'],
    })
  ).body;
  const ayesha = new Phone('203.0.113.2');
  await joinAs(ayesha, c.token, { newName: 'Ayesha' });

  advance(65 * MIN); // 08:05 on 6 Dec
  const morning = (await c.owner.req('GET', '/api/today')).body.doses[0];
  const given = await c.owner.req('POST', '/api/doses', {
    itemId: item.id,
    at: morning.at,
    status: 'given',
  });
  advance(MIN);
  await ayesha.req('POST', `/api/doses/${given.body.record.id}/undo`);
  advance(MIN);
  await ayesha.req('POST', '/api/doses', { itemId: item.id, at: morning.at, status: 'given' });
  await c.owner.req('POST', '/api/measurements', { kind: 'bp', systolic: 138, diastolic: 86 });
  const u = await ayesha.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 300 });
  await c.owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 200 });
  advance(MIN);
  await c.owner.req('DELETE', `/api/measurements/${u.body.id ?? u.body.measurement?.id}`);

  advance(DAY + 2 * 60 * MIN); // 7 Dec, about 10:00 in Karachi
  return { ...c, item, ayesha };
}

describe('CK-113 export API', () => {
  it('FR-1008: only signed-in members can export', async () => {
    freezeClock(START);
    await setupCircle();
    const r = await new Phone('203.0.113.9').req('GET', '/api/export');
    expect(r.status).toBe(401);
  });

  it('FR-1002/FR-1004: every record by name, including undone and removed ones', async () => {
    const { owner } = await chart();
    const r = await owner.req('GET', '/api/export');
    expect(r.status).toBe(200);
    const body = r.body as ExportBody;
    expect(body).toMatchObject({
      format: 1,
      recipientName: 'Dad',
      timeZone: 'Asia/Karachi',
      startDate: '2026-12-06',
      generatedBy: 'Omar',
    });
    expect(body.items).toHaveLength(1);
    expect(body.items[0]!.versions[0]).toMatchObject({ name: 'Insulin', changedBy: 'Omar' });
    expect(body.doses.map((d) => [d.status, d.by, d.undoneBy])).toEqual([
      ['given', 'Omar', 'Ayesha'],
      ['given', 'Ayesha', null],
    ]);
    expect(body.readings.map((m) => [m.kind, m.by, m.removedBy])).toEqual([
      ['bp', 'Omar', null],
      ['urine', 'Ayesha', 'Omar'],
      ['urine', 'Omar', null],
    ]);
  });

  it('FR-1007: no PIN, hash, salt, session, invite token or alert keys', async () => {
    const { owner, token } = await chart();
    const r = await owner.req('GET', '/api/export');
    const circle = await env.DB.prepare(
      'SELECT pin_hash, pin_salt, invite_token FROM circle',
    ).first<{
      pin_hash: string;
      pin_salt: string;
      invite_token: string;
    }>();
    for (const secret of [circle!.pin_hash, circle!.pin_salt, circle!.invite_token, token]) {
      expect(r.text).not.toContain(secret);
    }
    for (const cookie of owner.cookies.values()) expect(r.text).not.toContain(cookie);
    expect(r.text).not.toMatch(/pin|salt|token|session|endpoint|p256dh/i);
  });

  it('FR-1003: the daily summary equals History for the same days', async () => {
    const { owner } = await chart();
    const body = (await owner.req('GET', '/api/export')).body as ExportBody;
    const [head, ...rows] = parseCsv(
      exportFiles(body).find((f) => f.name === 'daily_summary.csv')!.text,
    );
    const sum = rows.map((r) =>
      Object.fromEntries(head!.map((h, i) => [h, i === 0 ? r[i] : Number(r[i])])),
    );
    const history = (await owner.req('GET', '/api/history')).body.days as {
      date: string;
      given: number;
      skipped: number;
      notMarked: number;
      urineTotalMl: number;
      bpCount: number;
    }[];
    expect(
      sum.map((s) => [
        s.date,
        s.doses_given,
        s.doses_skipped,
        s.doses_not_marked,
        s.urine_total_ml,
        s.bp_readings,
      ]),
    ).toEqual(
      [...history]
        .reverse()
        .map((h) => [h.date, h.given, h.skipped, h.notMarked, h.urineTotalMl, h.bpCount]),
    );
  });
});

describe('CK-1010 one year at a time (IMP-251)', () => {
  it('FR-1010: the years joined equal the whole chart', async () => {
    const advance = freezeClock(Date.parse('2026-12-31T02:00:00Z')); // 07:00 on 31 Dec in Karachi
    const { owner } = await setupCircle();
    const item = (
      await owner.req('POST', '/api/schedule', {
        kind: 'insulin',
        name: 'Insulin',
        times: ['08:00', '23:30'],
      })
    ).body;
    // 08:05 and 23:35 on 31 Dec, 08:05 on 1 Jan (still 2026-12-31T19:00Z at midnight there), then
    // the same in 2028.
    for (const step of [65 * MIN, 15.5 * 60 * MIN, 8.5 * 60 * MIN, 366 * DAY]) {
      // Opened now and then on the way, so a year does not end the sign-in.
      for (let left = step; left > 0; left -= 30 * DAY) {
        advance(Math.min(left, 30 * DAY));
        await owner.req('GET', '/api/me');
      }
      const clock = Date.parse((await owner.req('GET', '/api/health')).body.time);
      const doses = (await owner.req('GET', '/api/today')).body.doses as {
        at: string;
        record: unknown;
      }[];
      const due = doses.filter((d) => !d.record && Date.parse(d.at) <= clock).at(-1)!;
      const r = await owner.req('POST', '/api/doses', {
        itemId: item.id,
        at: due.at,
        status: 'given',
      });
      expect(r.status).toBe(201);
      await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 200 });
    }
    const whole = (await owner.req('GET', '/api/export')).body as ExportBody;
    const years: ExportBody[] = [];
    for (const y of [2026, 2027, 2028]) {
      const r = await owner.req('GET', `/api/export?year=${y}`);
      expect(r.status).toBe(200);
      years.push(r.body);
    }
    expect(years.map((y) => [y.doses.length, y.readings.length])).toEqual([
      [2, 2],
      [1, 1],
      [1, 1],
    ]);
    expect(mergeExports(years)).toEqual(whole);
  });

  it('FR-1010: a year outside the chart, or not a year, is refused', async () => {
    const { owner } = await chart();
    for (const y of ['2025', '2027', 'all', '']) {
      const r = await owner.req('GET', `/api/export?year=${y}`);
      expect([r.status, r.body.error.code]).toEqual([400, 'invalid_input']);
    }
  });
});
