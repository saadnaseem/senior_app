import { describe, expect, it } from 'vitest';
import { DAY, MIN, Phone, freezeClock, joinAs, setupCircle } from './helpers';

// Dad is in Asia/Karachi (UTC+5). The chart starts 6 Dec at 07:00 there (02:00Z).
const START = Date.parse('2026-12-06T02:00:00Z');

async function twoDays() {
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

  // 6 Dec: 08:00 given at 08:05, two urine entries, 20:00 left open.
  advance(65 * MIN);
  const morning = (await c.owner.req('GET', '/api/today')).body.doses[0];
  await c.owner.req('POST', '/api/doses', { itemId: item.id, at: morning.at, status: 'given' });
  await c.owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 300 });
  await ayesha.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 200 });

  // Now 7 Dec, 10:00 in Karachi.
  advance(DAY + 2 * 60 * MIN - 5 * MIN);
  return { ...c, item, ayesha, advance };
}

const day = async (p: Phone, date: string) => (await p.req('GET', `/api/history/${date}`)).body;

describe('CK-82 history list and day view', () => {
  it('FR-701/FR-702: days newest first with counts and urine totals', async () => {
    const { owner } = await twoDays();
    const r = await owner.req('GET', '/api/history');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      startDate: '2026-12-06',
      editableFrom: '2026-11-07',
      more: false,
    });
    expect(r.body.days).toEqual([
      {
        date: '2026-12-07',
        total: 2,
        given: 0,
        skipped: 0,
        notMarked: 1,
        urineTotalMl: 0,
        bpCount: 0,
      },
      {
        date: '2026-12-06',
        total: 2,
        given: 1,
        skipped: 0,
        notMarked: 1,
        urineTotalMl: 500,
        bpCount: 0,
      },
    ]);
  });

  it('FR-703/FR-704: a past day shows its doses, readings and log', async () => {
    const { owner } = await twoDays();
    // FR-703: an item added today does not appear on yesterday.
    await owner.req('POST', '/api/schedule', { kind: 'medicine', name: 'Pills', times: ['11:00'] });
    const d = await day(owner, '2026-12-06');
    expect(d).toMatchObject({ date: '2026-12-06', editable: true, urineTotalMl: 500 });
    expect(d.doses.map((x: { hhmm: string; state: string }) => [x.hhmm, x.state])).toEqual([
      ['08:00', 'given'],
      ['20:00', 'overdue'],
    ]);
    expect(
      d.log.map((e: { action: string; by: string; late: boolean }) => [e.action, e.by, e.late]),
    ).toEqual([
      ['given', 'Omar', false],
      ['added', 'Omar', false],
      ['added', 'Ayesha', false],
    ]);
    expect(d.log[0]).toMatchObject({ kind: 'dose', name: 'Insulin', hhmm: '08:00' });
    expect(d.log[1]).toMatchObject({ kind: 'urine', value: '300 mL' });
    expect((await day(owner, '2026-12-07')).doses).toHaveLength(3);
  });

  it('FR-708: days before the chart, in the future or not real are unknown', async () => {
    const { owner } = await twoDays();
    for (const date of ['2026-12-05', '2026-12-08', '2026-02-30', 'yesterday']) {
      const r = await owner.req('GET', `/api/history/${date}`);
      expect(r.status).toBe(404);
      expect(r.body.error.code).toBe('day_unknown');
    }
  });

  it('FR-739: a day outside the chart says why', async () => {
    const { owner } = await twoDays();
    const why = async (date: string) =>
      (await owner.req('GET', `/api/history/${date}`)).body.error.message;
    expect(await why('2026-12-05')).toBe('The chart started on Sun, Dec 6, 2026.');
    expect(await why('2026-12-08')).toBe('That day has not happened yet.');
    expect(await why('2026-02-30')).toBe('That day is not in the care chart.');
  });

  it('FR-701: 30 days a page, then "show older"', async () => {
    const { owner, advance } = await twoDays();
    advance(31 * DAY); // 7 Jan: 33 days of chart
    const first = (await owner.req('GET', '/api/history')).body;
    expect(first.days).toHaveLength(30);
    expect(first.days[0].date).toBe('2027-01-07');
    expect(first.more).toBe(true);
    const second = (await owner.req('GET', `/api/history?before=${first.days.at(-1).date}`)).body;
    expect(second.days.map((d: { date: string }) => d.date)).toEqual([
      '2026-12-08',
      '2026-12-07',
      '2026-12-06',
    ]);
    expect(second.more).toBe(false);
    expect((await owner.req('GET', '/api/history?before=soon')).status).toBe(400);
  });
});

describe('CK-82 corrections', () => {
  it('FR-705/FR-706: mark yesterday’s missed dose given at the real time; it is marked added later', async () => {
    const { ayesha, item } = await twoDays();
    const evening = (await day(ayesha, '2026-12-06')).doses[1];
    const r = await ayesha.req('POST', '/api/doses', {
      itemId: item.id,
      at: evening.at,
      status: 'given',
      givenAt: '2026-12-06T15:10:00Z', // 20:10 Karachi
    });
    expect(r.status).toBe(201);
    expect(r.body.record).toMatchObject({ by: 'Ayesha', givenAt: '2026-12-06T15:10:00.000Z' });
    const d = await day(ayesha, '2026-12-06');
    expect(d.doses[1].state).toBe('given');
    expect(d.log.at(-1)).toMatchObject({ action: 'given', by: 'Ayesha', late: true });
    const list = (await ayesha.req('GET', '/api/history')).body.days;
    expect(list[1]).toMatchObject({ given: 2, notMarked: 0 });
  });

  it('FR-706: skip with a reason; undo; the log keeps every step', async () => {
    const { owner, ayesha, item } = await twoDays();
    const evening = (await day(owner, '2026-12-06')).doses[1];
    const s = await ayesha.req('POST', '/api/doses', {
      itemId: item.id,
      at: evening.at,
      status: 'skipped',
      reason: 'Dad refused',
    });
    expect(s.status).toBe(201);
    expect((await owner.req('POST', `/api/doses/${s.body.record.id}/undo`)).status).toBe(200);
    const d = await day(owner, '2026-12-06');
    expect(d.doses[1].record).toBeNull();
    expect(d.log.slice(-2)).toMatchObject([
      { action: 'skipped', by: 'Ayesha', reason: 'Dad refused', late: true },
      { action: 'undone', by: 'Omar', late: true },
    ]);
  });

  it('FR-706: add and remove readings on a past day', async () => {
    const { owner, advance } = await twoDays();
    const add = await owner.req('POST', '/api/measurements', {
      kind: 'urine',
      volumeMl: 150,
      takenAt: '2026-12-06T16:00:00Z', // 21:00 on 6 Dec in Karachi
    });
    expect(add.status).toBe(201);
    let d = await day(owner, '2026-12-06');
    expect(d.urineTotalMl).toBe(650);
    expect((await owner.req('GET', '/api/today')).body.urineTotalMl).toBe(0);
    advance(MIN);
    expect((await owner.req('DELETE', `/api/measurements/${d.urine[0].id}`)).status).toBe(200);
    d = await day(owner, '2026-12-06');
    expect(d.urineTotalMl).toBe(350);
    expect(d.log.slice(-2)).toMatchObject([
      { kind: 'urine', action: 'added', value: '150 mL', late: true },
      { kind: 'urine', action: 'removed', value: '300 mL', by: 'Omar', late: true },
    ]);
  });

  it('FR-708: a given time before the day’s midnight or in the future is refused', async () => {
    const { owner, item } = await twoDays();
    const evening = (await day(owner, '2026-12-06')).doses[1];
    for (const givenAt of ['2026-12-05T18:59:00Z', '2026-12-07T06:00:00Z']) {
      const r = await owner.req('POST', '/api/doses', {
        itemId: item.id,
        at: evening.at,
        status: 'given',
        givenAt,
      });
      expect(r.status).toBe(400);
    }
  });

  it('FR-707: after 30 days the day is view only and changes are refused', async () => {
    const { owner, item, advance } = await twoDays();
    const before = await day(owner, '2026-12-06');
    advance(30 * DAY); // 6 Jan: 6 Dec is 31 days back
    const d = await day(owner, '2026-12-06');
    expect(d.editable).toBe(false);
    expect(d.log).toHaveLength(3);
    const dose = await owner.req('POST', '/api/doses', {
      itemId: item.id,
      at: before.doses[1].at,
      status: 'skipped',
    });
    expect(dose.status).toBe(409);
    expect(dose.body.error).toMatchObject({
      code: 'too_old',
      message: 'Days more than 30 days ago can no longer be changed.',
    });
    const add = await owner.req('POST', '/api/measurements', {
      kind: 'urine',
      volumeMl: 100,
      takenAt: '2026-12-06T16:00:00Z',
    });
    expect(add.body.error.code).toBe('too_old');
    // 7 Dec is exactly 30 days back: still open.
    expect((await day(owner, '2026-12-07')).editable).toBe(true);
  });
});

const activity = async (p: Phone, before?: string) =>
  (
    await p.req(
      'GET',
      `/api/history/activity${before ? `?before=${encodeURIComponent(before)}` : ''}`,
    )
  ).body;

describe('CK-85 All activity', () => {
  it('FR-711: every day newest first, with who, when, its care day and "added later"; an Edit is one line', async () => {
    const { owner, ayesha, advance } = await twoDays();
    const urine = (await day(owner, '2026-12-06')).urine as { id: string; volumeMl: number }[];
    const mine = urine.find((u) => u.volumeMl === 300)!;
    const hers = urine.find((u) => u.volumeMl === 200)!;
    // 7 Dec 10:00: Ayesha corrects yesterday's 300 to 350.
    const edit = await ayesha.req('PUT', `/api/measurements/${mine.id}`, {
      kind: 'urine',
      volumeMl: 350,
    });
    expect(edit.status).toBe(200);
    advance(MIN);
    await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 100 });
    advance(MIN);
    expect((await owner.req('DELETE', `/api/measurements/${hers.id}`)).status).toBe(200);

    const r = await owner.req('GET', '/api/history/activity');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ timeZone: 'Asia/Karachi', more: false });
    expect(r.body.next).toBeUndefined();
    const e = r.body.entries;
    expect(e.slice(0, 3)).toMatchObject([
      {
        kind: 'urine',
        action: 'removed',
        value: '200 mL',
        by: 'Omar',
        at: '2026-12-07T05:02:00.000Z',
        date: '2026-12-06',
        late: true,
      },
      {
        kind: 'urine',
        action: 'added',
        value: '100 mL',
        by: 'Omar',
        at: '2026-12-07T05:01:00.000Z',
        date: '2026-12-07',
        late: false,
      },
      {
        kind: 'urine',
        action: 'changed',
        value: '350 mL',
        was: '300 mL',
        by: 'Ayesha',
        at: '2026-12-07T05:00:00.000Z',
        date: '2026-12-06',
        late: true,
      },
    ]);
    // 6 Dec 08:05: three things in the same moment, all on their own day. (The schedule's
    // "added Insulin" line, FR-724, is older still and has its own test.)
    const sameMoment = e.slice(3).filter((x: { kind: string }) => x.kind !== 'schedule');
    expect(sameMoment).toHaveLength(3);
    expect(
      sameMoment
        .map((x: { kind: string; action: string; by: string; value?: string; name?: string }) =>
          [x.kind, x.action, x.by, x.value ?? x.name].join(' '),
        )
        .sort(),
    ).toEqual(['dose given Omar Insulin', 'urine added Ayesha 200 mL', 'urine added Omar 300 mL']);
    for (const x of sameMoment) {
      expect(x).toMatchObject({ at: '2026-12-06T03:05:00.000Z', date: '2026-12-06', late: false });
    }
    // The Edit's removal of 300 is folded into "changed".
    expect(e.filter((x: { action: string }) => x.action === 'removed')).toHaveLength(1);
  });

  it('FR-711: an undone dose shows both lines with the dose as scheduled that day', async () => {
    const { owner, ayesha, item, advance } = await twoDays();
    const evening = (await day(owner, '2026-12-06')).doses[1];
    const s = await ayesha.req('POST', '/api/doses', {
      itemId: item.id,
      at: evening.at,
      status: 'skipped',
      reason: 'Dad refused',
    });
    advance(MIN);
    await owner.req('POST', `/api/doses/${s.body.record.id}/undo`);
    const e = (await activity(owner)).entries;
    expect(e.slice(0, 2)).toMatchObject([
      { kind: 'dose', action: 'undone', name: 'Insulin', hhmm: '20:00', by: 'Omar', late: true },
      {
        kind: 'dose',
        action: 'skipped',
        name: 'Insulin',
        hhmm: '20:00',
        by: 'Ayesha',
        reason: 'Dad refused',
        date: '2026-12-06',
        late: true,
      },
    ]);
  });

  it('FR-711: 50 a page with "Show more"; lines at the same moment are never skipped or repeated', async () => {
    freezeClock(START);
    const { owner } = await setupCircle();
    for (let i = 0; i < 55; i++) {
      const r = await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 10 + i });
      expect(r.status).toBe(201);
    }
    const first = await activity(owner);
    expect(first.entries).toHaveLength(50);
    expect(first.more).toBe(true);
    expect(first.next).toEqual(expect.any(String));
    const second = await activity(owner, first.next);
    expect(second.entries).toHaveLength(5);
    expect(second.more).toBe(false);
    expect(second.next).toBeUndefined();
    const values = [...first.entries, ...second.entries].map((x: { value: string }) => x.value);
    expect(new Set(values).size).toBe(55);
    const keys = [...first.entries, ...second.entries].map((x: { key: string }) => x.key);
    expect(new Set(keys).size).toBe(55);
  });

  it('FR-711: a bad cursor is invalid_input; a signed-out phone gets nothing', async () => {
    const { owner } = await twoDays();
    for (const before of ['soon', '2026-12-07T05:00:00.000Z', '2026-12-07T05:00:00.000Z~xx:1']) {
      const r = await owner.req(
        'GET',
        `/api/history/activity?before=${encodeURIComponent(before)}`,
      );
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe('invalid_input');
    }
    expect((await new Phone('203.0.113.9').req('GET', '/api/history/activity')).status).toBe(401);
  });
});

describe('CK-87 All activity filters (IMP-016)', () => {
  const lines = (body: {
    entries: { kind: string; action?: string; change?: string; by: string }[];
  }) => body.entries.map((x) => `${x.kind} ${x.action ?? x.change} ${x.by}`);
  const get = async (p: Phone, q: string) => (await p.req('GET', `/api/history/activity${q}`)).body;

  it('FR-722: filter by what, by item and by who; the choices list items and people', async () => {
    const { owner, item } = await twoDays();
    const all = await get(owner, '');
    expect(all.choices.items).toEqual([{ id: item.id, name: 'Insulin', stopped: false }]);
    expect(all.choices.people.map((p: { name: string }) => p.name).sort()).toEqual([
      'Ayesha',
      'Omar',
    ]);
    expect(lines(await get(owner, '?what=doses'))).toEqual(['dose given Omar']);
    expect(lines(await get(owner, '?what=schedule'))).toEqual(['schedule add Omar']);
    expect(lines(await get(owner, '?what=urine')).sort()).toEqual([
      'urine added Ayesha',
      'urine added Omar',
    ]);
    expect(lines(await get(owner, '?what=bp'))).toEqual([]);
    // An item filter keeps that item's lines only: readings have no item.
    expect(lines(await get(owner, `?item=${item.id}`))).toEqual([
      'dose given Omar',
      'schedule add Omar',
    ]);
    const ayeshaId = all.choices.people.find((p: { name: string }) => p.name === 'Ayesha').id;
    expect(lines(await get(owner, `?who=${ayeshaId}`))).toEqual(['urine added Ayesha']);
    expect(lines(await get(owner, `?what=doses&who=${ayeshaId}`))).toEqual([]);
  });

  it('FR-722: pages keep the filter; a bad filter is refused', async () => {
    freezeClock(START);
    const { owner } = await setupCircle();
    for (let i = 0; i < 52; i++) {
      await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 10 + i });
    }
    await owner.req('POST', '/api/measurements', { kind: 'bp', systolic: 120, diastolic: 80 });
    const first = await get(owner, '?what=urine');
    expect(first.entries).toHaveLength(50);
    const second = await get(owner, `?what=urine&before=${encodeURIComponent(first.next)}`);
    expect(second.entries).toHaveLength(2);
    expect(
      [...first.entries, ...second.entries].every((x: { kind: string }) => x.kind === 'urine'),
    ).toBe(true);
    for (const q of ['?what=pills', '?item=nope', '?who=1; DROP TABLE member']) {
      const r = await owner.req('GET', `/api/history/activity${q}`);
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe('invalid_input');
    }
  });
});

describe('CK-88 schedule changes in All activity (IMP-070)', () => {
  it('FR-724: added, changed and stopped show with who, when and before → after', async () => {
    const advance = freezeClock(START);
    const { owner } = await setupCircle();
    const item = (
      await owner.req('POST', '/api/schedule', { kind: 'medicine', name: 'Pill', times: ['20:00'] })
    ).body;
    advance(MIN);
    const edited = await owner.req('PUT', `/api/schedule/${item.id}`, {
      version: item.version,
      name: 'Pill',
      times: ['21:00'],
    });
    expect(edited.status).toBe(200);
    advance(MIN);
    const stop = await owner.req('DELETE', `/api/schedule/${item.id}`, {
      version: edited.body.version,
    });
    expect(stop.status).toBe(200);
    const e = (await activity(owner)).entries.filter(
      (x: { kind: string }) => x.kind === 'schedule',
    );
    expect(e).toMatchObject([
      { change: 'stop', itemName: 'Pill', by: 'Omar', at: new Date(START + 2 * MIN).toISOString() },
      {
        change: 'edit',
        itemName: 'Pill',
        by: 'Omar',
        fields: [{ field: 'times', before: ['20:00'], after: ['21:00'] }],
      },
      { change: 'add', itemName: 'Pill', by: 'Omar', at: new Date(START).toISOString() },
    ]);
  });

  it('FR-724: schedule lines page with the rest and are never repeated', async () => {
    freezeClock(START);
    const { owner } = await setupCircle();
    for (let i = 0; i < 3; i++) {
      await owner.req('POST', '/api/schedule', {
        kind: 'medicine',
        name: `P${i}`,
        times: ['20:00'],
      });
    }
    for (let i = 0; i < 49; i++) {
      await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 10 + i });
    }
    const first = await activity(owner);
    const second = await activity(owner, first.next);
    const keys = [...first.entries, ...second.entries].map((x: { key: string }) => x.key);
    expect(keys).toHaveLength(52);
    expect(new Set(keys).size).toBe(52);
  });
});
