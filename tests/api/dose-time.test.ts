// 003 FR-216 (improvements IMP-023): change a given dose's time in one step.
import { describe, expect, it } from 'vitest';
import { givenInstant } from '../../src/shared/today';
import { Phone, freezeClock, joinAs, setupCircle } from './helpers';

const MIN = 60_000;

async function circle() {
  // 07:00 in Karachi; a pill at 08:00.
  const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z'));
  const c = await setupCircle();
  const ayesha = new Phone('203.0.113.2');
  await joinAs(ayesha, c.token, { newName: 'Ayesha' });
  const item = (
    await c.owner.req('POST', '/api/schedule', {
      kind: 'medicine',
      name: 'Pills',
      times: ['08:00'],
    })
  ).body;
  advance(70 * MIN); // 08:10
  const dose = (await c.owner.req('GET', '/api/today')).body.doses[0];
  return { ...c, ayesha, advance, item, dose };
}

describe('CK-37 change time', () => {
  it('FR-216: one step, the dose stays given, the log has one line', async () => {
    const { owner, ayesha, item, dose, advance } = await circle();
    const rec = (
      await owner.req('POST', '/api/doses', { itemId: item.id, at: dose.at, status: 'given' })
    ).body.record;
    advance(MIN);
    const earlier = '2026-12-06T03:02:00.000Z'; // 08:02
    const r = await ayesha.req('POST', `/api/doses/${rec.id}/time`, { givenAt: earlier });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ state: 'given', record: { givenAt: earlier, by: 'Ayesha' } });
    const date = (await owner.req('GET', '/api/today')).body.date;
    const log = (await owner.req('GET', `/api/history/${date}`)).body.log;
    expect(log.map((e: { action: string; by: string }) => [e.action, e.by])).toEqual([
      ['given', 'Omar'],
      ['retimed', 'Ayesha'],
    ]);
    expect(log[1]).toMatchObject({ wasGivenAt: rec.givenAt, givenAt: earlier });
    // 008 FR-711 (IMP-357): All activity has the same two lines, not an undo and a new mark.
    const all = (await owner.req('GET', '/api/history/activity')).body.entries.filter(
      (e: { kind: string }) => e.kind === 'dose',
    );
    expect(all.map((e: { action: string; by: string }) => [e.action, e.by])).toEqual([
      ['retimed', 'Ayesha'],
      ['given', 'Omar'],
    ]);
    expect(all[0]).toMatchObject({ wasGivenAt: rec.givenAt, givenAt: earlier });
    // A plain undo still shows as one.
    advance(MIN);
    const now = (await owner.req('GET', '/api/today')).body.doses[0].record;
    expect((await owner.req('POST', `/api/doses/${now.id}/undo`)).status).toBe(200);
    const after = (await owner.req('GET', '/api/history/activity')).body.entries.filter(
      (e: { kind: string }) => e.kind === 'dose',
    );
    expect(after.map((e: { action: string }) => e.action)).toEqual(['undone', 'retimed', 'given']);
    // The old record can no longer be changed.
    expect(
      (await owner.req('POST', `/api/doses/${rec.id}/time`, { givenAt: earlier })).body.error.code,
    ).toBe('record_gone');
  });

  it('FR-216: a refused time changes nothing', async () => {
    const { owner, item, dose } = await circle();
    const rec = (
      await owner.req('POST', '/api/doses', { itemId: item.id, at: dose.at, status: 'given' })
    ).body.record;
    for (const givenAt of ['2026-12-06T09:00:00.000Z', '2026-12-05T10:00:00.000Z', 'nope']) {
      const r = await owner.req('POST', `/api/doses/${rec.id}/time`, { givenAt });
      expect(r.body.error).toMatchObject({ code: 'invalid_input', fields: ['givenAt'] });
    }
    const d = (await owner.req('GET', '/api/today')).body.doses[0];
    expect(d.record).toMatchObject({ id: rec.id, givenAt: rec.givenAt });
  });

  it('FR-216: a skipped or undone record cannot have its time changed', async () => {
    const { owner, item, dose } = await circle();
    const rec = (
      await owner.req('POST', '/api/doses', { itemId: item.id, at: dose.at, status: 'skipped' })
    ).body.record;
    const r = await owner.req('POST', `/api/doses/${rec.id}/time`, {
      givenAt: '2026-12-06T03:02:00.000Z',
    });
    expect(r.body.error.code).toBe('invalid_input');
    await owner.req('POST', `/api/doses/${rec.id}/undo`);
    const again = await owner.req('POST', `/api/doses/${rec.id}/time`, {
      givenAt: '2026-12-06T03:02:00.000Z',
    });
    expect(again.body.error.code).toBe('record_gone');
  });
});

describe('CK-284 the given time across midnight', () => {
  const at = (s: string) => new Date(`${s}+05:00`).toISOString(); // Karachi
  /** One dose at `time` on 6 December, with the clock at `now`. */
  async function night(time: string, now: string) {
    const start = Date.parse('2026-12-04T12:00:00Z');
    const advance = freezeClock(start);
    const c = await setupCircle();
    const item = (
      await c.owner.req('POST', '/api/schedule', {
        kind: 'medicine',
        name: 'Night pills',
        times: [time],
      })
    ).body;
    advance(Date.parse(at(now)) - start);
    return { ...c, dose: { itemId: item.id, at: at(`2026-12-06T${time}`) } };
  }

  it('FR-284: givenAt 20 hours before the dose is refused and nothing is saved', async () => {
    const { owner, dose } = await night('22:00', '2026-12-07T00:31');
    const wrong = at('2026-12-06T00:30');
    const r = await owner.req('POST', '/api/doses', { ...dose, status: 'given', givenAt: wrong });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatchObject({ code: 'invalid_input', fields: ['givenAt'] });
    const all = await owner.req('POST', '/api/doses/all', { doses: [dose], givenAt: wrong });
    expect(all.status).toBe(400);
    const day = (await owner.req('GET', '/api/history/2026-12-06')).body;
    expect(day.doses[0].record).toBeNull();

    const good = at('2026-12-07T00:30');
    const g = await owner.req('POST', '/api/doses', { ...dose, status: 'given', givenAt: good });
    expect(g.body.record.givenAt).toBe(good);
    const re = await owner.req('POST', `/api/doses/${g.body.record.id}/time`, { givenAt: wrong });
    expect(re.status).toBe(400);
    // It stays on its own day.
    expect((await owner.req('GET', '/api/history/2026-12-06')).body.doses[0].record.givenAt).toBe(
      good,
    );
  });

  it('FR-216: a 00:10 dose may be recorded as given at 23:55 the evening before', async () => {
    const { owner, dose } = await night('00:10', '2026-12-06T00:20');
    const before = at('2026-12-05T23:55');
    const g = await owner.req('POST', '/api/doses', { ...dose, status: 'given' });
    expect(g.status).toBe(201);
    const r = await owner.req('POST', `/api/doses/${g.body.record.id}/time`, { givenAt: before });
    expect(r.status).toBe(200);
    expect(r.body.record.givenAt).toBe(before);
    const far = await owner.req('POST', `/api/doses/${r.body.record.id}/time`, {
      givenAt: at('2026-12-05T22:00'),
    });
    expect(far.status).toBe(400);
  });

  it('FR-284: "given now" stays allowed however early, and can be corrected before it is due', async () => {
    const { owner, dose } = await night('23:00', '2026-12-06T09:00');
    const g = await owner.req('POST', '/api/doses', { ...dose, status: 'given' });
    expect(g.status).toBe(201);
    const earlier = at('2026-12-06T08:15');
    const r = await owner.req('POST', `/api/doses/${g.body.record.id}/time`, { givenAt: earlier });
    expect(r.body.record.givenAt).toBe(earlier);
  });
});

describe('CK-284 the given time of a dose that was moved', () => {
  const at = (s: string) => new Date(`${s}+05:00`).toISOString(); // Karachi
  const real = at('2026-12-06T08:05');
  /** Insulin at 8:00 AM on 6 December, moved at 9:00 AM to 9:00 PM starting now; then `then`. */
  async function moved(
    then: string,
    before?: (c: Awaited<ReturnType<typeof setupCircle>>, id: string) => Promise<void>,
  ) {
    let clock = Date.parse('2026-12-06T02:00:00Z'); // 07:00
    const advance = freezeClock(clock);
    const goTo = (s: string) => {
      advance(Date.parse(at(s)) - clock);
      clock = Date.parse(at(s));
    };
    const c = await setupCircle();
    const item = (
      await c.owner.req('POST', '/api/schedule', {
        kind: 'medicine',
        name: 'Pills',
        times: ['08:00'],
      })
    ).body;
    goTo('2026-12-06T08:10');
    if (before) await before(c, item.id);
    goTo('2026-12-06T09:00');
    const edit = await c.owner.req('PUT', `/api/schedule/${item.id}`, {
      version: 1,
      startsTomorrow: false,
      kind: 'medicine',
      name: 'Pills',
      times: ['21:00'],
    });
    expect(edit.status).toBe(200);
    goTo(then);
    const day = async () => (await c.owner.req('GET', '/api/history/2026-12-06')).body.doses;
    return { ...c, item, day, dose: { itemId: item.id, at: at('2026-12-06T21:00') } };
  }

  it.each(['2026-12-06T21:30', '2026-12-07T09:00'])(
    'FR-284: moved from 8:00 AM to 9:00 PM, really given at 8:05 AM, entered %s',
    async (then) => {
      const { owner, dose, day } = await moved(then);
      const [open] = await day();
      expect(open).toMatchObject({ hhmm: '21:00', movedFrom: { at: at('2026-12-06T08:00') } });
      // The sheet means that morning, and the server takes it.
      const picked = givenInstant(
        open,
        '2026-12-06',
        '08:05',
        'Asia/Karachi',
        Date.parse(at(then)),
      );
      expect(picked).toEqual({ at: real, date: '2026-12-06' });
      const r = await owner.req('POST', '/api/doses', { ...dose, status: 'given', givenAt: real });
      expect(r.status).toBe(201);
      expect(r.body.record.givenAt).toBe(real);
    },
  );

  it('FR-284: given 8:05 AM, moved, then undone in the evening: the true time can be entered', async () => {
    let id = '';
    const { owner, dose, day } = await moved('2026-12-06T21:30', async (c, itemId) => {
      const g = await c.owner.req('POST', '/api/doses', {
        itemId,
        at: at('2026-12-06T08:00'),
        status: 'given',
        givenAt: real,
      });
      id = g.body.record.id;
    });
    expect((await owner.req('POST', `/api/doses/${id}/undo`)).status).toBe(200);
    const [open] = await day();
    expect(open).toMatchObject({ hhmm: '21:00', record: null });
    const r = await owner.req('POST', '/api/doses', { ...dose, status: 'given', givenAt: real });
    expect(r.status).toBe(201);
  });

  it('FR-284: Change time follows the same rule for a moved dose', async () => {
    const { owner, dose } = await moved('2026-12-06T21:30');
    const g = await owner.req('POST', '/api/doses', { ...dose, status: 'given' });
    const r = await owner.req('POST', `/api/doses/${g.body.record.id}/time`, { givenAt: real });
    expect(r.status).toBe(200);
    expect(r.body.record.givenAt).toBe(real);
    // The dose keeps its first time once marked, so the sheet still agrees with the server.
    expect(r.body.movedFrom.at).toBe(at('2026-12-06T08:00'));
    const back = await owner.req('POST', `/api/doses/${r.body.record.id}/time`, {
      givenAt: at('2026-12-05T21:00'),
    });
    expect(back.status).toBe(400);
  });

  it('FR-284: Give all takes a time only if it is right for each dose, moved or not', async () => {
    const { owner, dose } = await moved('2026-12-06T21:30', async (c) => {
      const r = await c.owner.req('POST', '/api/schedule', {
        kind: 'medicine',
        name: 'Evening pill',
        times: ['21:00'],
      });
      expect(r.status).toBe(201);
    });
    const doses = (await owner.req('GET', '/api/today')).body.doses.map(
      (d: { itemId: string; at: string }) => ({ itemId: d.itemId, at: d.at }),
    );
    expect(doses).toHaveLength(2);
    expect(doses).toContainEqual(dose);
    // 8:05 AM is right for the moved one only, in either order.
    for (const list of [doses, [...doses].reverse()]) {
      const r = await owner.req('POST', '/api/doses/all', { doses: list, givenAt: real });
      expect(r.status).toBe(400);
      expect(r.body.error.message).toBe('That is more than 12 hours before the dose.');
    }
    const both = at('2026-12-06T09:30');
    const ok = await owner.req('POST', '/api/doses/all', { doses, givenAt: both });
    expect(ok.status).toBe(201);
    expect(ok.body.doses.map((d: { record: { givenAt: string } }) => d.record.givenAt)).toEqual([
      both,
      both,
    ]);
  });

  it('FR-284: the refusal says why', async () => {
    const start = Date.parse('2026-12-06T02:00:00Z');
    const advance = freezeClock(start);
    const { owner } = await setupCircle();
    const item = (
      await owner.req('POST', '/api/schedule', {
        kind: 'medicine',
        name: 'Pills',
        times: ['22:00'],
      })
    ).body;
    advance(15.5 * 60 * MIN); // 22:30
    const give = (givenAt: string) =>
      owner.req('POST', '/api/doses', {
        itemId: item.id,
        at: at('2026-12-06T22:00'),
        status: 'given',
        givenAt,
      });
    expect((await give(at('2026-12-06T09:00'))).body.error).toMatchObject({
      code: 'invalid_input',
      fields: ['givenAt'],
      message: 'That is more than 12 hours before the dose.',
    });
    expect((await give(at('2026-12-06T23:00'))).body.error.message).toBe(
      'That time has not happened yet.',
    );
  });
});

describe('IMP-353 a dose a reading completed', () => {
  it('FR-216: its time cannot be changed here; the dose and the reading stay as they were', async () => {
    const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z'));
    const { owner } = await setupCircle();
    const item = (
      await owner.req('POST', '/api/schedule', { kind: 'bp', name: 'BP check', times: ['08:00'] })
    ).body;
    advance(70 * MIN); // 08:10
    const dose = (await owner.req('GET', '/api/today')).body.doses[0];
    const reading = await owner.req('POST', '/api/measurements', {
      kind: 'bp',
      systolic: 130,
      diastolic: 80,
      dose: { itemId: item.id, at: dose.at },
    });
    expect(reading.status).toBe(201);
    advance(10 * MIN);
    const before = (await owner.req('GET', '/api/today')).body.doses[0].record;
    const r = await owner.req('POST', `/api/doses/${before.id}/time`, {
      givenAt: '2026-12-06T03:02:00.000Z',
    });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatchObject({ code: 'invalid_input', fields: ['givenAt'] });
    const after = (await owner.req('GET', '/api/today')).body;
    expect(after.doses[0].record).toMatchObject({ id: before.id, givenAt: before.givenAt });
    expect(after.bp).toHaveLength(1);
  });
});
