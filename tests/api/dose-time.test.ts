// 003 FR-216 (improvements IMP-023): change a given dose's time in one step.
import { describe, expect, it } from 'vitest';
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
    const { owner, ayesha, item, dose } = await circle();
    const rec = (
      await owner.req('POST', '/api/doses', { itemId: item.id, at: dose.at, status: 'given' })
    ).body.record;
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
