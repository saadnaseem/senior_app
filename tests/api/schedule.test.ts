import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { Phone, SETUP, freezeClock, joinAs, setupCircle } from './helpers';

const INSULIN = {
  kind: 'insulin',
  name: 'Insulin',
  doseText: '10 units',
  usualBy: 'Mom',
  times: ['20:00', '08:00'],
};

async function twoPhones() {
  const c = await setupCircle();
  const ayesha = new Phone('203.0.113.2');
  expect((await joinAs(ayesha, c.token, { newName: 'Ayesha' })).status).toBe(201);
  return { ...c, ayesha };
}

describe('CK-23 adding items', () => {
  it('FR-102/FR-103: each kind can be added and is seen by every member', async () => {
    const { owner, ayesha } = await twoPhones();
    for (const item of [
      INSULIN,
      {
        kind: 'medicine',
        name: 'Morning pills',
        doseText: 'Metformin 500 mg, Amlodipine 5 mg',
        times: ['08:00'],
      },
      { kind: 'bp', name: 'BP check', times: ['09:00'] },
    ]) {
      expect((await owner.req('POST', '/api/schedule', item)).status).toBe(201);
    }
    const r = await ayesha.req('GET', '/api/schedule');
    expect(r.status).toBe(200);
    expect(r.body.timeZone).toBe('Asia/Karachi');
    expect(r.body.items.map((i: { kind: string }) => i.kind)).toEqual([
      'insulin',
      'medicine',
      'bp',
    ]);
    expect(r.body.items[0]).toMatchObject({
      version: 1,
      name: 'Insulin',
      doseText: '10 units',
      usualBy: 'Mom',
      times: ['08:00', '20:00'],
    });
  });

  it('FR-103: optional fields are trimmed; blank becomes empty', async () => {
    const { owner } = await setupCircle();
    const r = await owner.req('POST', '/api/schedule', {
      kind: 'bp',
      name: '  BP   check ',
      doseText: '   ',
      usualBy: null,
      times: ['09:00'],
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ name: 'BP check', doseText: null, usualBy: null });
  });

  it.each([
    ['no times', { ...INSULIN, times: [] }, 'times'],
    [
      '7 times',
      { ...INSULIN, times: ['01:00', '02:00', '03:00', '04:00', '05:00', '06:00', '07:00'] },
      'times',
    ],
    ['same time twice', { ...INSULIN, times: ['08:00', '08:00'] }, 'times'],
    ['bad time', { ...INSULIN, times: ['8am'] }, 'times'],
    ['blank name', { ...INSULIN, name: '  ' }, 'name'],
    ['41-char name', { ...INSULIN, name: 'x'.repeat(41) }, 'name'],
    ['61-char dose', { ...INSULIN, doseText: 'x'.repeat(61) }, 'doseText'],
    ['31-char label', { ...INSULIN, usualBy: 'x'.repeat(31) }, 'usualBy'],
    ['unknown kind', { ...INSULIN, kind: 'eyedrops' }, 'kind'],
  ])('FR-103: refuses %s', async (_, body, field) => {
    const { owner } = await setupCircle();
    const r = await owner.req('POST', '/api/schedule', body);
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('invalid_input');
    expect(r.body.error.fields).toContain(field);
  });

  it('FR-114: the 31st item is refused', async () => {
    const { owner } = await setupCircle();
    for (let i = 0; i < 30; i++) {
      expect(
        (await owner.req('POST', '/api/schedule', { ...INSULIN, name: `Item ${i}` })).status,
      ).toBe(201);
    }
    const r = await owner.req('POST', '/api/schedule', INSULIN);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('schedule_full');
  });

  it("FR-131: the full-schedule message names the recipient, not 'Dad'", async () => {
    const owner = new Phone();
    expect(
      (await owner.req('POST', '/api/setup', { ...SETUP, recipientName: 'Nani' })).status,
    ).toBe(201);
    for (let i = 0; i < 30; i++) {
      await owner.req('POST', '/api/schedule', { ...INSULIN, name: `Item ${i}` });
    }
    const r = await owner.req('POST', '/api/schedule', INSULIN);
    expect(r.body.error.message).toBe(
      "Nani's schedule has 30 items, which is the most it can hold.",
    );
  });
});

describe('CK-24 editing and stopping', () => {
  it('FR-105: an edit is seen by the other phone', async () => {
    const { owner, ayesha } = await twoPhones();
    const item = (await owner.req('POST', '/api/schedule', INSULIN)).body;
    const r = await ayesha.req('PUT', `/api/schedule/${item.id}`, {
      version: 1,
      name: 'Insulin',
      doseText: '12 units',
      usualBy: 'Mom',
      times: ['08:00', '21:00'],
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ version: 2, doseText: '12 units', times: ['08:00', '21:00'] });
    expect((await owner.req('GET', '/api/schedule')).body.items[0].times).toEqual([
      '08:00',
      '21:00',
    ]);
  });

  it('FR-111: a stale edit is refused with the latest values', async () => {
    const { owner, ayesha } = await twoPhones();
    const item = (await owner.req('POST', '/api/schedule', INSULIN)).body;
    const edit = { version: 1, name: 'Insulin', times: ['09:00'] };
    expect((await owner.req('PUT', `/api/schedule/${item.id}`, edit)).status).toBe(200);
    const r = await ayesha.req('PUT', `/api/schedule/${item.id}`, { ...edit, times: ['10:00'] });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('schedule_conflict');
    expect(r.body.error.message).toBe("Someone just changed this — here's the latest.");
    expect(r.body.error.item).toMatchObject({ version: 2, times: ['09:00'] });
  });

  it('FR-111: two edits at the same moment: one wins, one conflicts', async () => {
    const { owner, ayesha } = await twoPhones();
    const item = (await owner.req('POST', '/api/schedule', INSULIN)).body;
    const [a, b] = await Promise.all([
      owner.req('PUT', `/api/schedule/${item.id}`, {
        version: 1,
        name: 'Insulin',
        times: ['09:00'],
      }),
      ayesha.req('PUT', `/api/schedule/${item.id}`, {
        version: 1,
        name: 'Insulin',
        times: ['10:00'],
      }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
  });

  it('an edit that changes nothing adds no version', async () => {
    const { owner } = await setupCircle();
    const item = (await owner.req('POST', '/api/schedule', INSULIN)).body;
    const r = await owner.req('PUT', `/api/schedule/${item.id}`, { ...INSULIN, version: 1 });
    expect(r.body.version).toBe(1);
  });

  it('FR-106: a stopped item leaves the schedule but stays on record', async () => {
    const { owner, ayesha } = await twoPhones();
    const item = (await owner.req('POST', '/api/schedule', INSULIN)).body;
    expect((await owner.req('DELETE', `/api/schedule/${item.id}`, { version: 1 })).status).toBe(
      200,
    );
    expect((await ayesha.req('GET', '/api/schedule')).body.items).toEqual([]);
    const again = await ayesha.req('PUT', `/api/schedule/${item.id}`, { ...INSULIN, version: 2 });
    expect(again.status).toBe(404);
    expect(again.body.error.code).toBe('item_not_found');
    const kept = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM care_item_version WHERE item_id = ?',
    )
      .bind(item.id)
      .first<{ n: number }>();
    expect(kept?.n).toBe(2);
  });

  it('FR-111: stopping with a stale version is refused', async () => {
    const { owner } = await setupCircle();
    const item = (await owner.req('POST', '/api/schedule', INSULIN)).body;
    await owner.req('PUT', `/api/schedule/${item.id}`, {
      version: 1,
      name: 'Insulin',
      times: ['09:00'],
    });
    const r = await owner.req('DELETE', `/api/schedule/${item.id}`, { version: 1 });
    expect(r.status).toBe(409);
  });
});

describe('CK-25 change history', () => {
  it('FR-107/FR-108: newest first, who, before and after; removed members keep their name', async () => {
    const advance = freezeClock();
    const { owner, ayesha } = await twoPhones();
    const ayeshaId = (await ayesha.req('GET', '/api/me')).body.member.id;
    const item = (await ayesha.req('POST', '/api/schedule', INSULIN)).body;
    advance(60_000);
    await owner.req('PUT', `/api/schedule/${item.id}`, {
      ...INSULIN,
      version: 1,
      times: ['08:00', '21:00'],
    });
    advance(60_000);
    await owner.req('DELETE', `/api/schedule/${item.id}`, { version: 2 });
    expect((await owner.req('DELETE', `/api/members/${ayeshaId}`)).status).toBe(200);

    const r = await owner.req('GET', '/api/schedule/changes');
    expect(r.status).toBe(200);
    expect(
      r.body.map((c: { change: string; memberName: string }) => [c.change, c.memberName]),
    ).toEqual([
      ['stop', 'Omar'],
      ['edit', 'Omar'],
      ['add', 'Ayesha'],
    ]);
    expect(r.body[1]).toMatchObject({
      itemName: 'Insulin',
      kind: 'insulin',
      at: '2026-12-06T12:01:00.000Z',
      fields: [{ field: 'times', before: ['08:00', '20:00'], after: ['08:00', '21:00'] }],
    });
  });

  it('FR-108: at most 50 changes', async () => {
    const { owner } = await setupCircle();
    for (let i = 0; i < 26; i++)
      await owner.req('POST', '/api/schedule', { ...INSULIN, name: `I${i}` });
    const items = (await owner.req('GET', '/api/schedule')).body.items;
    for (const it of items) await owner.req('DELETE', `/api/schedule/${it.id}`, { version: 1 });
    expect((await owner.req('GET', '/api/schedule/changes')).body).toHaveLength(50);
  });

  it('CON-102: versions cannot be rewritten or deleted', async () => {
    const { owner } = await setupCircle();
    const item = (await owner.req('POST', '/api/schedule', INSULIN)).body;
    await expect(
      env.DB.prepare("UPDATE care_item_version SET name = 'x' WHERE item_id = ?")
        .bind(item.id)
        .run(),
    ).rejects.toThrow(/append-only/);
    await expect(
      env.DB.prepare('DELETE FROM care_item_version WHERE item_id = ?').bind(item.id).run(),
    ).rejects.toThrow(/append-only/);
  });
});

describe('CK-26 schedule needs a session', () => {
  it('FR-116: every schedule route refuses a phone that is not signed in', async () => {
    const { owner } = await setupCircle();
    const item = (await owner.req('POST', '/api/schedule', INSULIN)).body;
    const stranger = new Phone('198.51.100.9');
    for (const [method, path, body] of [
      ['GET', '/api/schedule'],
      ['GET', '/api/schedule/changes'],
      ['POST', '/api/schedule', INSULIN],
      ['PUT', `/api/schedule/${item.id}`, { ...INSULIN, version: 1 }],
      ['DELETE', `/api/schedule/${item.id}`, { version: 1 }],
    ] as const) {
      const r = await stranger.req(method, path, body);
      expect(r.status).toBe(401);
      expect(r.body.error.code).toBe('not_signed_in');
    }
  });
});

describe('FR-117 a dose marked early is never orphaned', () => {
  // Karachi is UTC+5: 14:00Z is 19:00 there, before tonight's 20:00 (15:00Z) dose.
  const EVENING = { ...INSULIN, times: ['20:00'] };
  const DOSE_AT = '2026-12-06T15:00:00.000Z';

  async function markedEarly() {
    const advance = freezeClock(Date.parse('2026-12-06T14:00:00Z'));
    const c = await setupCircle();
    const item = (await c.owner.req('POST', '/api/schedule', EVENING)).body;
    advance(40 * 60_000); // 19:40
    const g = await c.owner.req('POST', '/api/doses', {
      itemId: item.id,
      at: DOSE_AT,
      status: 'given',
    });
    expect(g.status).toBe(201);
    advance(5 * 60_000); // 19:45
    return { ...c, item, advance };
  }

  const tonight = async (phone: Phone) =>
    (await phone.req('GET', '/api/today')).body.doses.map(
      (d: { hhmm: string; state: string }) => `${d.hhmm} ${d.state}`,
    );

  it('FR-117: "Start now" that would drop the marked 20:00 dose is refused; "Start tomorrow" works', async () => {
    const { owner, item } = await markedEarly();
    const now = await owner.req('PUT', `/api/schedule/${item.id}`, {
      ...EVENING,
      times: ['21:00'],
      version: 1,
    });
    expect(now.status).toBe(409);
    expect(now.body.error.code).toBe('dose_marked_today');
    expect(now.body.error.message).toContain('8:00 PM');
    expect(await tonight(owner)).toEqual(['20:00 given']);

    const later = await owner.req('PUT', `/api/schedule/${item.id}`, {
      ...EVENING,
      times: ['21:00'],
      version: 1,
      startsTomorrow: true,
    });
    expect(later.status).toBe(200);
    expect(await tonight(owner)).toEqual(['20:00 given']);
  });

  it('FR-117: adding a time while keeping the marked one is still allowed now', async () => {
    const { owner, item } = await markedEarly();
    const r = await owner.req('PUT', `/api/schedule/${item.id}`, {
      ...EVENING,
      times: ['20:00', '22:00'],
      version: 1,
    });
    expect(r.status).toBe(200);
    expect(await tonight(owner)).toEqual(['20:00 given', '22:00 later']);
  });

  it('FR-117: stopping the item keeps tonight’s Given on Today, History and the report', async () => {
    const { owner, item, advance } = await markedEarly();
    const s = await owner.req('DELETE', `/api/schedule/${item.id}`, { version: 1 });
    expect(s.status).toBe(200);
    expect(await tonight(owner)).toEqual(['20:00 given']);
    advance(60 * 60_000); // 20:45, the dose is past
    const h = await owner.req('GET', '/api/history');
    expect(h.body.days[0]).toMatchObject({ date: '2026-12-06', total: 1, given: 1 });
    const rep = await owner.req('GET', '/api/report?from=2026-12-06&to=2026-12-06');
    expect(rep.body.totals).toMatchObject({ due: 1, given: 1 });
  });
});

describe('CK-132 a new item whose time already passed today (IMP-068)', () => {
  // Dad is in Asia/Karachi (setupCircle): 22:00Z is 03:00 there on 7 Dec.
  const THREE_AM = Date.parse('2026-12-06T22:00:00Z');
  const pill = { kind: 'medicine', name: 'Night pill', times: ['02:30', '21:00'] };
  const todayTimes = async (p: Phone) =>
    (
      (await p.req('GET', '/api/today')).body.doses as {
        name: string;
        hhmm: string;
        state: string;
      }[]
    )
      .filter((d) => d.name === 'Night pill')
      .map((d) => `${d.hhmm} ${d.state}`);

  it('FR-132: "count today" puts the passed 2:30 AM dose on Today as overdue', async () => {
    freezeClock(THREE_AM);
    const { owner } = await setupCircle();
    const r = await owner.req('POST', '/api/schedule', { ...pill, countToday: true });
    expect(r.status).toBe(201);
    expect(await todayTimes(owner)).toEqual(['02:30 overdue', '21:00 later']);
  });

  it('FR-132: without it, the passed time starts tomorrow (FR-109 unchanged)', async () => {
    freezeClock(THREE_AM);
    const { owner } = await setupCircle();
    expect((await owner.req('POST', '/api/schedule', pill)).status).toBe(201);
    expect(await todayTimes(owner)).toEqual(['21:00 later']);
  });
});
