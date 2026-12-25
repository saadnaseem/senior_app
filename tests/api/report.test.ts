import { describe, expect, it } from 'vitest';
import { DAY, MIN, Phone, freezeClock, joinAs, setupCircle } from './helpers';

// Chart starts 6 Dec, 07:00 Karachi (02:00Z).
async function week() {
  const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z'));
  const c = await setupCircle();
  const insulin = (
    await c.owner.req('POST', '/api/schedule', {
      kind: 'insulin',
      name: 'Insulin',
      times: ['08:00', '20:00'],
    })
  ).body;
  const ayesha = new Phone('203.0.113.2');
  await joinAs(ayesha, c.token, { newName: 'Ayesha' });
  const doses = async () => (await c.owner.req('GET', '/api/today')).body.doses;
  const mark = (p: Phone, at: string, status: string, reason?: string) =>
    p.req('POST', '/api/doses', { itemId: insulin.id, at, status, reason });

  // 6 Dec: morning given, evening skipped with a reason; BP; urine 300 + 200.
  advance(65 * MIN);
  await mark(c.owner, (await doses())[0].at, 'given');
  await c.owner.req('POST', '/api/measurements', {
    kind: 'bp',
    systolic: 130,
    diastolic: 80,
    pulse: 70,
  });
  await c.owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 300 });
  await ayesha.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 200 });
  advance(12 * 60 * MIN); // 20:05
  await mark(ayesha, (await doses())[1].at, 'skipped', 'Dad refused');
  // 7 Dec: morning given at 08:05, evening not marked; renamed from 8 Dec on.
  advance(12 * 60 * MIN);
  await mark(c.owner, (await doses())[0].at, 'given');
  await c.owner.req('PUT', `/api/schedule/${insulin.id}`, {
    version: 1,
    name: 'Insulin (Lantus)',
    times: ['08:00', '20:00'],
    startsTomorrow: true,
  });
  advance(DAY); // 8 Dec 08:05: nothing marked yet; 08:00 not yet overdue
  return { ...c, ayesha, advance };
}

describe('CK-102 doctor report', () => {
  it('FR-902 FR-903 FR-904 FR-905 FR-906: counts per item, skips with reasons, BP, urine', async () => {
    const { owner } = await week();
    const r = await owner.req('GET', '/api/report?from=2026-12-06&to=2026-12-08');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      recipientName: 'Dad',
      timeZone: 'Asia/Karachi',
      from: '2026-12-06',
      to: '2026-12-08',
      generatedBy: 'Omar',
    });
    expect(r.body.items).toEqual([
      {
        itemId: expect.any(String),
        name: 'Insulin (Lantus)',
        kind: 'insulin',
        due: 4,
        given: 2,
        skipped: 1,
        notMarked: 1,
      },
    ]);
    expect(r.body.totals).toEqual({ due: 4, given: 2, skipped: 1, notMarked: 1 });
    expect(r.body.skips).toEqual([
      { date: '2026-12-06', hhmm: '20:00', name: 'Insulin', reason: 'Dad refused', by: 'Ayesha' },
    ]);
    expect(r.body.bp).toEqual([
      { takenAt: '2026-12-06T03:05:00.000Z', systolic: 130, diastolic: 80, pulse: 70 },
    ]);
    expect(r.body.urine).toEqual([{ date: '2026-12-06', totalMl: 500, entries: 2 }]);
  });

  it('FR-908: the report matches History for the same days', async () => {
    const { owner } = await week();
    const report = (await owner.req('GET', '/api/report?from=2026-12-06&to=2026-12-08')).body;
    const days = (await owner.req('GET', '/api/history')).body.days as {
      given: number;
      skipped: number;
      notMarked: number;
      urineTotalMl: number;
      bpCount: number;
    }[];
    const sum = (k: 'given' | 'skipped' | 'notMarked' | 'urineTotalMl' | 'bpCount') =>
      days.reduce((n, d) => n + d[k], 0);
    expect(report.totals).toEqual({
      due: sum('given') + sum('skipped') + sum('notMarked'),
      given: sum('given'),
      skipped: sum('skipped'),
      notMarked: sum('notMarked'),
    });
    expect(report.urine.reduce((n: number, u: { totalMl: number }) => n + u.totalMl, 0)).toBe(
      sum('urineTotalMl'),
    );
    expect(report.bp).toHaveLength(sum('bpCount'));
  });

  it('FR-901: bad, reversed, too long, before the chart or future ranges are refused', async () => {
    const { owner } = await week();
    const code = async (q: string) => (await owner.req('GET', `/api/report?${q}`)).body.error?.code;
    expect(await code('from=2026-12-08&to=2026-12-06')).toBe('invalid_input');
    expect(await code('from=2026-12-06')).toBe('invalid_input');
    expect(await code('from=2026-12-05&to=2026-12-08')).toBe('day_unknown');
    expect(await code('from=2026-12-06&to=2026-12-09')).toBe('day_unknown');
    expect(
      (await owner.req('GET', '/api/report?from=2026-12-07&to=2026-12-07')).body.totals,
    ).toEqual({
      due: 2,
      given: 1,
      skipped: 0,
      notMarked: 1,
    });
  });
});

describe('CK-938 CK-939 medicine list (IMP-303)', () => {
  // Chart starts 6 Dec, 07:00 Karachi (02:00Z).
  async function chart() {
    const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z'));
    const c = await setupCircle();
    const add = async (item: object) => (await c.owner.req('POST', '/api/schedule', item)).body;
    const lantus = await add({
      kind: 'insulin',
      name: 'Lantus',
      doseText: '10 units',
      times: ['08:00', '20:00'],
    });
    const old = await add({ kind: 'medicine', name: 'Old pill', times: ['08:00'] });
    const prn = await add({
      kind: 'medicine',
      name: 'Paracetamol',
      doseText: '500 mg',
      times: [],
      asNeeded: { gapHours: 4, maxPerDay: 3 },
    });
    await add({ kind: 'bp', name: 'BP check', times: ['09:00'] });
    await add({ kind: 'custom', name: 'Walk', times: ['10:00'] });
    const doses = async () =>
      (await c.owner.req('GET', '/api/today')).body.doses as { itemId: string; at: string }[];
    const mark = async (itemId: string, status: string) => {
      const at = (await doses()).find((d) => d.itemId === itemId)!.at;
      return c.owner.req('POST', '/api/doses', { itemId, at, status, reason: 'Asleep' });
    };
    const list = async () => (await c.owner.req('GET', '/api/report/medicines')).body;
    return { ...c, advance, lantus, old, prn, mark, list };
  }

  it('FR-938: each medicine with its dose, times, limits and when it was last given', async () => {
    const { owner, advance, lantus, old, prn, mark, list } = await chart();
    advance(65 * MIN); // 08:05
    expect((await mark(lantus.id, 'given')).status).toBeLessThan(300);
    const given = new Date(Date.parse('2026-12-06T02:00:00Z') + 65 * MIN).toISOString();
    expect((await mark(old.id, 'skipped')).status).toBeLessThan(300);
    advance(60 * MIN); // 09:05
    const dose = await owner.req('POST', '/api/measurements', {
      kind: 'custom',
      itemId: prn.id,
      value: null,
    });
    expect(dose.status).toBeLessThan(300);
    const body = await list();
    expect(body).toMatchObject({
      recipientName: 'Dad',
      timeZone: 'Asia/Karachi',
      generatedBy: 'Omar',
      generatedAt: new Date(Date.parse(given) + 60 * MIN).toISOString(),
    });
    expect(body.items).toEqual([
      {
        itemId: lantus.id,
        name: 'Lantus',
        kind: 'insulin',
        doseText: '10 units',
        times: ['08:00', '20:00'],
        asNeeded: null,
        lastGivenAt: given,
      },
      // FR-939: a skipped dose is not "last given".
      {
        itemId: old.id,
        name: 'Old pill',
        kind: 'medicine',
        doseText: null,
        times: ['08:00'],
        asNeeded: null,
        lastGivenAt: null,
      },
      {
        itemId: prn.id,
        name: 'Paracetamol',
        kind: 'medicine',
        doseText: '500 mg',
        times: [],
        asNeeded: { gapHours: 4, maxPerDay: 3 },
        lastGivenAt: new Date(Date.parse(given) + 60 * MIN).toISOString(),
      },
    ]);
    // Nothing about health beyond the schedule (no allergies, conditions or phone numbers).
    expect(Object.keys(body).sort()).toEqual(
      ['generatedAt', 'generatedBy', 'items', 'recipientName', 'timeZone'].sort(),
    );
  });

  it('FR-939: stopped items are absent; an undone dose is not last given; a waiting change is not on it', async () => {
    const { owner, advance, lantus, old, mark, list } = await chart();
    advance(65 * MIN);
    const given = await mark(lantus.id, 'given');
    await mark(old.id, 'given');
    expect(
      (await owner.req('DELETE', `/api/schedule/${old.id}`, { version: 1 })).status,
    ).toBeLessThan(300);
    const undo = await owner.req('POST', `/api/doses/${given.body.record.id}/undo`);
    expect(undo.status).toBeLessThan(300);
    const edit = await owner.req('PUT', `/api/schedule/${lantus.id}`, {
      version: 1,
      name: 'Lantus',
      doseText: '12 units',
      times: ['08:00', '20:00'],
      startsTomorrow: true,
    });
    expect(edit.status).toBe(200);
    const items = (await list()).items as { name: string; doseText: string; lastGivenAt: string }[];
    expect(items.map((i) => i.name)).toEqual(['Lantus', 'Paracetamol']);
    expect(items[0]).toMatchObject({ doseText: '10 units', lastGivenAt: null });
    advance(DAY);
    expect((await list()).items[0]).toMatchObject({ doseText: '12 units' });
  });

  it('FR-938: needs a signed-in member', async () => {
    await chart();
    const r = await new Phone('203.0.113.9').req('GET', '/api/report/medicines');
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBeTruthy();
  });
});
