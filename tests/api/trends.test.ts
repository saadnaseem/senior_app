import { describe, expect, it } from 'vitest';
import { DAY, MIN, freezeClock, setupCircle } from './helpers';

// The chart starts 6 Dec, 07:00 in Karachi (02:00Z).
async function threeDays() {
  const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z'));
  const c = await setupCircle();
  const item = (
    await c.owner.req('POST', '/api/schedule', {
      kind: 'insulin',
      name: 'Insulin',
      times: ['08:00'],
    })
  ).body;
  const give = async () => {
    const d = (await c.owner.req('GET', '/api/today')).body.doses[0];
    await c.owner.req('POST', '/api/doses', { itemId: item.id, at: d.at, status: 'given' });
  };
  advance(65 * MIN); // 6 Dec 08:05
  await give();
  await c.owner.req('POST', '/api/measurements', { kind: 'bp', systolic: 130, diastolic: 80 });
  await c.owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 400 });
  advance(DAY); // 7 Dec: dose left unmarked
  const gone = (
    await c.owner.req('POST', '/api/measurements', { kind: 'bp', systolic: 150, diastolic: 95 })
  ).body;
  await c.owner.req('DELETE', `/api/measurements/${gone.id}`);
  advance(DAY); // 8 Dec
  await give();
  await c.owner.req('POST', '/api/measurements', {
    kind: 'bp',
    systolic: 140,
    diastolic: 88,
    pulse: 72,
  });
  return { ...c, advance };
}

describe('CK-92 trends API', () => {
  it('FR-801–FR-804: range clamps to the chart start; days oldest first; live BP only', async () => {
    const { owner } = await threeDays();
    const r = await owner.req('GET', '/api/trends?days=7');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ from: '2026-12-06', to: '2026-12-08' });
    expect(
      r.body.days.map(
        (d: { date: string; given: number; notMarked: number; urineTotalMl: number }) => [
          d.date,
          d.given,
          d.notMarked,
          d.urineTotalMl,
        ],
      ),
    ).toEqual([
      ['2026-12-06', 1, 0, 400],
      ['2026-12-07', 0, 1, 0],
      ['2026-12-08', 1, 0, 0],
    ]);
    expect(r.body.bp).toEqual([
      { takenAt: '2026-12-06T03:05:00.000Z', systolic: 130, diastolic: 80, pulse: null },
      { takenAt: '2026-12-08T03:05:00.000Z', systolic: 140, diastolic: 88, pulse: 72 },
    ]);
  });

  it('FR-801: 7-day range after the chart is older than a week', async () => {
    const { owner, advance } = await threeDays();
    advance(10 * DAY); // 18 Dec
    const r = await owner.req('GET', '/api/trends?days=7');
    expect(r.body).toMatchObject({ from: '2026-12-12', to: '2026-12-18' });
    expect(r.body.days).toHaveLength(7);
    expect(r.body.bp).toEqual([]);
    expect((await owner.req('GET', '/api/trends?days=90')).body.days).toHaveLength(13);
  });

  it('FR-801: only 7, 30 or 90 days', async () => {
    const { owner } = await threeDays();
    for (const q of ['days=14', 'days=abc', 'days=-7']) {
      expect((await owner.req('GET', `/api/trends?${q}`)).status).toBe(400);
    }
    expect((await owner.req('GET', '/api/trends')).body.from).toBe('2026-12-06');
  });
});
