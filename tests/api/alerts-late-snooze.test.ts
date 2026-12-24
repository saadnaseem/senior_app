// 005 FR-411: any snooze the server accepts rings once when it ends, however late the dose is.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { pruneAlerts, sweep } from '../../src/worker/lib/alerts';
import { setOutbound } from '../../src/worker/lib/outbound';
import { DAY, MIN, freezeClock, setupCircle } from './helpers';

const START = Date.parse('2026-12-06T02:00:00Z'); // 07:00 in Karachi
const EIGHT = '2026-12-06T03:00:00.000Z';
const DUE = Date.parse(EIGHT);

/** Insulin at 08:00 and the group; the clock is set in minutes after the dose. */
async function world() {
  const advance = freezeClock(START);
  const { owner } = await setupCircle();
  const item = (
    await owner.req('POST', '/api/schedule', { kind: 'insulin', name: 'Insulin', times: ['08:00'] })
  ).body;
  const s = { tg: [] as string[], down: false };
  setOutbound(async (_url, init) => {
    if (s.down) return Response.json({ ok: false }, { status: 500 });
    s.tg.push(JSON.parse(String(init?.body)).text as string);
    return Response.json({ ok: true });
  });
  await owner.req('POST', '/api/alerts/telegram', { chatId: '-1001234', chatTitle: 'Dad care' });
  s.tg.length = 0;
  let at = START;
  const to = (min: number) => {
    advance(DUE + min * MIN - at);
    at = DUE + min * MIN;
  };
  const run = () => sweep(env, at);
  /** Sweep every minute from..to, as the cron does; the minutes at which an alert went out. */
  const rings = async (from: number, until: number) => {
    const out: number[] = [];
    for (let m = from; m <= until; m++) {
      to(m);
      const before = s.tg.length;
      await run();
      for (let i = before; i < s.tg.length; i++) out.push(m);
    }
    return out;
  };
  const snooze = async (min: number, dose = EIGHT) => {
    to(min);
    const r = await owner.req('POST', '/api/alerts/snooze', { itemId: item.id, at: dose });
    expect(r.status).toBe(200);
    return r.body as { until: string };
  };
  return { owner, item, s, to, run, rings, snooze };
}

describe('CK-411 a snooze rings when it ends, however late (FR-411)', () => {
  for (const min of [126, 131, 180, 600])
    it(`FR-411: snoozed at +${min} min, it rings once, at +${min + 10}`, async () => {
      const { rings, snooze, s } = await world();
      expect(await rings(118, 125)).toEqual([118, 120]);
      await snooze(min);
      expect(await rings(min, min + 40)).toEqual([min + 10]);
      expect(s.tg.at(-1)).toContain('Insulin 8:00 AM is still not marked (Omar snoozed it).');
    });

  it('FR-411: snoozed again before and after it ends: one alert for each snooze that ran out', async () => {
    const { rings, snooze } = await world();
    await snooze(131);
    await snooze(136); // replaces the first: nothing at +141
    expect(await rings(136, 150)).toEqual([146]);
    await snooze(150);
    expect(await rings(150, 200)).toEqual([160]);
  });

  it('FR-411: marked during the snooze, it stays quiet', async () => {
    const { owner, item, rings, snooze } = await world();
    await snooze(180);
    await owner.req('POST', '/api/doses', { itemId: item.id, at: EIGHT, status: 'given' });
    expect(await rings(181, 210)).toEqual([]);
  });

  it('FR-411: moved to a later time during the snooze, the old time stays quiet', async () => {
    const { owner, item, rings, snooze } = await world();
    await snooze(180);
    const r = await owner.req('PUT', `/api/schedule/${item.id}`, {
      name: 'Insulin',
      times: ['13:00'],
      version: 1,
      startsNow: true,
    });
    expect(r.status).toBe(200);
    expect(await rings(181, 210)).toEqual([]);
  });

  it('FR-411: its item stopped during the snooze, the dose is still on the chart and rings', async () => {
    const { owner, item, rings, snooze } = await world();
    await snooze(180);
    expect((await owner.req('DELETE', `/api/schedule/${item.id}`, { version: 1 })).status).toBe(
      200,
    );
    expect((await owner.req('GET', '/api/today')).body.doses).toMatchObject([
      { at: EIGHT, record: null },
    ]);
    expect(await rings(181, 210)).toEqual([190]);
  });

  it('FR-411/FR-409: a late "snooze over" that fails is retried, then not sent again', async () => {
    const { rings, snooze, s } = await world();
    await snooze(180);
    s.down = true;
    expect(await rings(181, 190)).toEqual([]);
    s.down = false;
    expect(await rings(191, 220)).toEqual([191]);
  });

  it('FR-411/FR-405: two sweeps at once send it once', async () => {
    const { run, snooze, s, to } = await world();
    await snooze(180);
    to(190);
    await Promise.all([run(), run()]);
    expect(s.tg).toHaveLength(1);
  });

  it('FR-411: a dose from three days ago rings too', async () => {
    const { rings, snooze } = await world();
    const min = (3 * DAY) / MIN + 180; // 11:00, past the alerts of that day's own dose
    await snooze(min);
    expect(await rings(min, min + 20)).toEqual([min + 10]);
  });

  it('FR-411/NFR-405: the daily prune neither loses a snooze nor repeats its alert', async () => {
    const { rings, snooze, to } = await world();
    const old = (8 * DAY) / MIN + 180;
    await snooze(old);
    to(old + 5);
    await pruneAlerts(env, DUE + (old + 5) * MIN);
    expect(await rings(old + 5, old + 10)).toEqual([old + 10]);
    await pruneAlerts(env, DUE + (old + 10) * MIN);
    expect(await rings(old + 11, old + 30)).toEqual([]);
  });
});
