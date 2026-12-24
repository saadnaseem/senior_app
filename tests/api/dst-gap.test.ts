import { describe, expect, it } from 'vitest';
import { MIN, Phone, SETUP, freezeClock } from './helpers';

// 003 FR-241 / 002 FR-140 (improvements IMP-034): New York springs forward at 02:00 on
// 2027-03-14, so 02:00-02:59 never happens on the clock that day.
async function newYorkSpringForward() {
  const advance = freezeClock(Date.parse('2027-03-14T05:30:00Z')); // 00:30 EST
  const owner = new Phone();
  const s = await owner.req('POST', '/api/setup', { ...SETUP, timeZone: 'America/New_York' });
  expect(s.status).toBe(201);
  const item = (
    await owner.req('POST', '/api/schedule', {
      kind: 'medicine',
      name: 'Pills',
      times: ['02:15', '02:45', '03:00', '03:15'],
    })
  ).body;
  return { owner, item, advance };
}

type Row = { hhmm: string; at: string; state: string; snooze?: unknown };

describe('FR-241 spring-forward gap times stay separate doses', () => {
  it('FR-241: 02:15, 02:45 and 03:00 are three doses in clock order; 03:15 is untouched', async () => {
    const { owner } = await newYorkSpringForward();
    const doses: Row[] = (await owner.req('GET', '/api/today')).body.doses;
    expect(doses.map((d) => d.hhmm)).toEqual(['02:15', '02:45', '03:00', '03:15']);
    expect(new Set(doses.map((d) => d.at)).size).toBe(4);
    expect(doses.map((d) => d.at)).toEqual([
      '2027-03-14T06:59:37.500Z', // T - 22.5 s
      '2027-03-14T06:59:52.500Z', // T - 7.5 s
      '2027-03-14T07:00:00.000Z', // 03:00 EDT
      '2027-03-14T07:15:00.000Z', // 03:15 EDT
    ]);
  });

  it('FR-241: marking one gap dose marks only that one, and snoozing another snoozes only it', async () => {
    const { owner, item, advance } = await newYorkSpringForward();
    advance(95 * MIN); // 07:05Z = 03:05 EDT: all three are due
    const before: Row[] = (await owner.req('GET', '/api/today')).body.doses;
    const at = (hhmm: string) => before.find((d) => d.hhmm === hhmm)!.at;

    const mark = await owner.req('POST', '/api/doses', {
      itemId: item.id,
      at: at('02:15'),
      status: 'given',
    });
    expect(mark.status).toBe(201);
    expect(mark.body).toMatchObject({ hhmm: '02:15', state: 'given' });
    const snooze = await owner.req('POST', '/api/alerts/snooze', {
      itemId: item.id,
      at: at('02:45'),
    });
    expect(snooze.status).toBe(200);

    const after: Row[] = (await owner.req('GET', '/api/today')).body.doses;
    expect(after.map((d) => [d.hhmm, d.state, Boolean(d.snooze)])).toEqual([
      ['02:15', 'given', false],
      ['02:45', 'due', true],
      ['03:00', 'due', false],
      ['03:15', 'later', false],
    ]);
  });
});

describe('002 FR-117 a marked dose inside the gap (IMP-292)', () => {
  it('FR-117: a "Start now" edit that keeps the marked 02:15 dose is not refused', async () => {
    const { owner, item, advance } = await newYorkSpringForward();
    advance(80 * MIN); // 01:50 EST
    const gap = (await owner.req('GET', '/api/today')).body.doses[0];
    await owner.req('POST', '/api/doses', { itemId: item.id, at: gap.at, status: 'given' });
    const put = (version: number, times: string[]) =>
      owner.req('PUT', `/api/schedule/${item.id}`, { version, name: 'Pills', times });
    const kept = await put(1, ['02:15', '03:00', '03:15']);
    expect(kept.status).toBe(200);
    // Taking it away is still refused, and named by its own time.
    const gone = await put(2, ['03:00', '03:15']);
    expect(gone.status).toBe(409);
    expect(gone.body.error.message).toContain("Today's 2:15 AM dose is already marked");
  });
});
