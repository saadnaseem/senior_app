// Review 2026-12-09, findings 1, 2, 5, 7, 8, 9 and 10 (003 FR-258 – FR-262, 004 FR-340,
// 010 FR-921 / FR-922).
import { describe, expect, it, vi } from 'vitest';
import { setOutbound } from '../../src/worker/lib/outbound';
import { MIN, Phone, freezeClock, joinAs, setupCircle } from './helpers';

const H = 60 * MIN;

describe('FR-258 undo leaves a trace', () => {
  it('FR-258: a dose given and undone says who gave it and who undid it', async () => {
    // 07:00 in Karachi; insulin at 08:00.
    const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z'));
    const { owner, token, ownerId } = await setupCircle();
    const item = (
      await owner.req('POST', '/api/schedule', {
        kind: 'insulin',
        name: 'Insulin',
        times: ['08:00'],
      })
    ).body;
    const ayesha = new Phone('203.0.113.2');
    await joinAs(ayesha, token, { newName: 'Ayesha' });
    advance(65 * MIN);
    const at = (await owner.req('GET', '/api/today')).body.doses[0].at;
    const given = await ayesha.req('POST', '/api/doses', { itemId: item.id, at, status: 'given' });
    expect(given.body.record.byId).not.toBe(ownerId);
    advance(5 * MIN);
    expect((await owner.req('POST', `/api/doses/${given.body.record.id}/undo`)).status).toBe(200);
    const d = (await owner.req('GET', '/api/today')).body.doses[0];
    expect(d.record).toBeNull();
    expect(d.undone).toMatchObject({ status: 'given', by: 'Ayesha', undoneBy: 'Omar' });
    expect(Date.parse(d.undone.undoneAt) - Date.parse(d.undone.at)).toBe(5 * MIN);
    // Given again: the note goes, the record is back.
    await owner.req('POST', '/api/doses', { itemId: item.id, at, status: 'given' });
    const again = (await owner.req('GET', '/api/today')).body.doses[0];
    expect(again.record.byId).toBe(ownerId);
    expect(again.undone).toBeNull();
  });
});

describe('FR-259 (D-047) a dose never marked last night is not on Today', () => {
  it('FR-259: after its alert window it leaves Today, and is on yesterday’s History day', async () => {
    // 6 Dec 23:00 in Karachi; insulin at 23:30.
    const advance = freezeClock(Date.parse('2026-12-06T18:00:00Z'));
    const { owner } = await setupCircle();
    const night = (
      await owner.req('POST', '/api/schedule', {
        kind: 'insulin',
        name: 'Night insulin',
        times: ['23:30'],
      })
    ).body;
    await owner.req('POST', '/api/schedule', { kind: 'medicine', name: 'Pills', times: ['09:00'] });
    advance(1.5 * H); // 7 Dec 00:30: its alerts still go out (FR-217)
    const ringing = (await owner.req('GET', '/api/today')).body;
    expect(ringing.yesterday.doses).toMatchObject([{ name: 'Night insulin', state: 'overdue' }]);
    advance(7.5 * H); // 08:00
    const t = await owner.req('GET', '/api/today');
    expect(t.body.yesterday).toBeNull();
    expect(t.body.band).toMatchObject({ headline: 'Nothing due yet', shown: false });
    expect(t.text).not.toContain('Not marked yesterday');
    const day = (await owner.req('GET', '/api/history/2026-12-06')).body;
    expect(day.doses).toMatchObject([{ name: 'Night insulin', record: null }]);
    const r = await owner.req('POST', '/api/doses', {
      itemId: night.id,
      at: day.doses[0].at,
      status: 'skipped',
      reason: 'Not given',
    });
    expect(r.status).toBe(201);
    const after = (await owner.req('GET', '/api/history/2026-12-06')).body;
    expect(after.doses[0].record).toMatchObject({ status: 'skipped' });
  });
});

describe('FR-260 a time moved after it was given', () => {
  it('FR-260: Start now that adds a time beyond the moved one says it was already given today', async () => {
    // 7 Dec 00:30 in Karachi; Metformin at 01:00.
    const advance = freezeClock(Date.parse('2026-12-06T19:30:00Z'));
    const { owner } = await setupCircle();
    const item = (
      await owner.req('POST', '/api/schedule', {
        kind: 'medicine',
        name: 'Metformin',
        times: ['01:00'],
      })
    ).body;
    advance(86 * MIN); // 01:56
    const first = (await owner.req('GET', '/api/today')).body.doses[0];
    await owner.req('POST', '/api/doses', { itemId: item.id, at: first.at, status: 'given' });
    const r = await owner.req('PUT', `/api/schedule/${item.id}`, {
      version: 1,
      startsTomorrow: false,
      kind: 'medicine',
      name: 'Metformin',
      times: ['03:30', '05:00'],
    });
    expect(r.status).toBe(200);
    // 002 FR-139 (D-029): 03:30 takes over the given 01:00 dose; 05:00 is a real new dose.
    const doses = (await owner.req('GET', '/api/today')).body.doses;
    expect(doses.map((d: { hhmm: string }) => d.hhmm)).toEqual(['01:00', '05:00']);
    expect(doses[0].alsoGiven).toBeNull();
    expect(doses[0].movedTo).toMatchObject({ hhmm: '03:30' });
    expect(doses[1].alsoGiven).toMatchObject({ hhmm: '01:00', by: 'Omar' });
  });

  it('FR-260: a second time of the same schedule (morning and evening) carries no note', async () => {
    const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z')); // 07:00
    const { owner } = await setupCircle();
    const item = (
      await owner.req('POST', '/api/schedule', {
        kind: 'insulin',
        name: 'Insulin',
        times: ['08:00', '20:00'],
      })
    ).body;
    advance(60 * MIN);
    const [am] = (await owner.req('GET', '/api/today')).body.doses;
    await owner.req('POST', '/api/doses', { itemId: item.id, at: am.at, status: 'given' });
    const [, pm] = (await owner.req('GET', '/api/today')).body.doses;
    expect(pm.alsoGiven).toBeNull();
  });
});

describe('FR-262 undoing a BP check removes its reading', () => {
  it('FR-262: the reading goes with the undo, so recording it again is no duplicate', async () => {
    const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z')); // 07:00
    const { owner } = await setupCircle();
    const item = (
      await owner.req('POST', '/api/schedule', { kind: 'bp', name: 'BP check', times: ['08:00'] })
    ).body;
    advance(60 * MIN);
    const at = (await owner.req('GET', '/api/today')).body.doses[0].at;
    const m = await owner.req('POST', '/api/measurements', {
      kind: 'bp',
      systolic: 130,
      diastolic: 85,
      dose: { itemId: item.id, at },
    });
    expect(m.status).toBe(201);
    const rec = (await owner.req('GET', '/api/today')).body.doses[0].record;
    expect(rec.reading).toContain('130/85');
    await owner.req('POST', `/api/doses/${rec.id}/undo`);
    expect((await owner.req('GET', '/api/today')).body.bp).toEqual([]);
  });

  it('FR-262 (IMP-349): removing the reading opens the check again, also after its time was changed', async () => {
    const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z')); // 07:00
    const { owner } = await setupCircle();
    const item = (
      await owner.req('POST', '/api/schedule', { kind: 'bp', name: 'BP check', times: ['08:00'] })
    ).body;
    advance(90 * MIN);
    const at = (await owner.req('GET', '/api/today')).body.doses[0].at;
    const m = await owner.req('POST', '/api/measurements', {
      kind: 'bp',
      systolic: 130,
      diastolic: 85,
      dose: { itemId: item.id, at },
    });
    const first = (await owner.req('GET', '/api/today')).body.doses[0].record;
    // An older phone, or the API itself, may still change the time: that makes a new record.
    const moved = await owner.req('POST', `/api/doses/${first.id}/time`, { givenAt: at });
    const now = (await owner.req('GET', '/api/today')).body.doses[0].record;
    if (moved.status === 200) expect(now.id).not.toBe(first.id);
    expect((await owner.req('DELETE', `/api/measurements/${m.body.id}`, {})).status).toBe(200);
    const after = (await owner.req('GET', '/api/today')).body;
    expect(after.bp).toEqual([]);
    expect(after.doses[0].record).toBeNull();
  });
});

describe('FR-340 the family BP alert limit', () => {
  it('FR-340: off by default; an admin sets it; a reading at or above it tells everyone', async () => {
    freezeClock(Date.parse('2026-12-06T02:00:00Z'));
    const { owner, token } = await setupCircle();
    const ayesha = new Phone('203.0.113.2');
    await joinAs(ayesha, token, { newName: 'Ayesha' });
    const calls: string[] = [];
    setOutbound(async (url, init) => {
      if (url.includes('/sendMessage')) calls.push(String(init?.body ?? ''));
      return Response.json({ ok: true });
    });
    await owner.req('POST', '/api/alerts/telegram', { chatId: '-1001234', chatTitle: 'Dad care' });
    calls.length = 0;

    expect((await owner.req('GET', '/api/alerts/settings')).body.bpLimit).toEqual({
      systolic: null,
      diastolic: null,
    });
    // No limit: a high reading tells nobody.
    await owner.req('POST', '/api/measurements', { kind: 'bp', systolic: 210, diastolic: 125 });
    await new Promise((ok) => setTimeout(ok, 50));
    expect(calls).toEqual([]);

    expect(
      (await ayesha.req('POST', '/api/alerts/bp-limit', { systolic: 180, diastolic: 120 })).status,
    ).toBe(403);
    const set = await owner.req('POST', '/api/alerts/bp-limit', { systolic: 180, diastolic: 120 });
    expect(set.status).toBe(200);
    expect((await ayesha.req('GET', '/api/alerts/settings')).body.bpLimit).toEqual({
      systolic: 180,
      diastolic: 120,
    });
    expect(
      (await owner.req('POST', '/api/alerts/bp-limit', { systolic: 20, diastolic: null })).status,
    ).toBe(400);

    await ayesha.req('POST', '/api/measurements', { kind: 'bp', systolic: 150, diastolic: 90 });
    await ayesha.req('POST', '/api/measurements', { kind: 'bp', systolic: 160, diastolic: 125 });
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toContain(
      "Dad's blood pressure was recorded as 160/125 by Ayesha at 7:00 AM. That is at or above the family's alert limit of 180/120.",
    );

    // Off again.
    await owner.req('POST', '/api/alerts/bp-limit', { systolic: null, diastolic: null });
    await owner.req('POST', '/api/measurements', { kind: 'bp', systolic: 210, diastolic: 125 });
    await new Promise((ok) => setTimeout(ok, 50));
    expect(calls).toHaveLength(1);
  });
});

describe('FR-921 / FR-922 the report says which doses', () => {
  it('FR-921: lists not-marked and late doses; FR-922: the schedule and its changes', async () => {
    const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z')); // 6 Dec 07:00
    const { owner } = await setupCircle();
    const item = (
      await owner.req('POST', '/api/schedule', {
        kind: 'insulin',
        name: 'Insulin',
        doseText: '10 units',
        times: ['08:00', '20:00'],
      })
    ).body;
    advance(3 * H); // 10:00: the 08:00 dose, two hours late
    const [am] = (await owner.req('GET', '/api/today')).body.doses;
    await owner.req('POST', '/api/doses', { itemId: item.id, at: am.at, status: 'given' });
    advance(13 * H); // 23:00: the 20:00 dose never marked
    await owner.req('PUT', `/api/schedule/${item.id}`, {
      version: 1,
      startsTomorrow: true,
      kind: 'insulin',
      name: 'Insulin',
      doseText: '12 units',
      times: ['08:00', '20:00'],
    });
    advance(10 * H); // 7 Dec 09:00
    const r = (await owner.req('GET', '/api/report?from=2026-12-06&to=2026-12-07')).body;
    expect(r.late).toEqual([
      expect.objectContaining({
        date: '2026-12-06',
        hhmm: '08:00',
        name: 'Insulin',
        minutes: 120,
        by: 'Omar',
      }),
    ]);
    expect(r.notMarked).toEqual(
      expect.arrayContaining([
        { date: '2026-12-06', hhmm: '20:00', name: 'Insulin', doseText: '10 units' },
        { date: '2026-12-07', hhmm: '08:00', name: 'Insulin', doseText: '12 units' },
      ]),
    );
    expect(r.schedule).toEqual([
      { name: 'Insulin', kind: 'insulin', doseText: '12 units', times: ['08:00', '20:00'] },
    ]);
    expect(
      r.changes.map((c: { date: string; change: string; doseText: string }) => [
        c.date,
        c.change,
        c.doseText,
      ]),
    ).toEqual([
      ['2026-12-06', 'add', '10 units'],
      ['2026-12-07', 'edit', '12 units'],
    ]);
  });
});
