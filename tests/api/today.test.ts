import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { Phone, freezeClock, joinAs, setupCircle } from './helpers';

const MIN = 60_000;
// Dad is in Asia/Karachi (UTC+5). The clock starts at 12:00Z = 17:00 there.
const insulin = {
  kind: 'insulin',
  name: 'Insulin',
  doseText: '10 units',
  times: ['08:00', '20:00'],
};

async function circleWithInsulin(start = Date.parse('2026-12-06T02:00:00Z')) {
  // 07:00 Karachi: the item exists before both of today's doses.
  const advance = freezeClock(start);
  const c = await setupCircle();
  const item = (await c.owner.req('POST', '/api/schedule', insulin)).body;
  const ayesha = new Phone('203.0.113.2');
  await joinAs(ayesha, c.token, { newName: 'Ayesha' });
  return { ...c, item, ayesha, advance };
}

describe('CK-32 today and dose records', () => {
  it('FR-201/FR-202: today lists doses with live states', async () => {
    const { owner, advance } = await circleWithInsulin();
    advance(75 * MIN); // 08:15
    const r = await owner.req('GET', '/api/today');
    expect(r.status).toBe(200);
    expect(r.body.date).toBe('2026-12-06');
    expect(r.body.doses.map((d: { hhmm: string; state: string }) => [d.hhmm, d.state])).toEqual([
      ['08:00', 'due'],
      ['20:00', 'later'],
    ]);
    expect(r.body.band).toMatchObject({ tone: 'due' });
    advance(30 * MIN); // 08:45
    expect((await owner.req('GET', '/api/today')).body.doses[0].state).toBe('overdue');
  });

  it('FR-203/FR-206: given once; a second record names who did it', async () => {
    const { owner, ayesha, item, advance } = await circleWithInsulin();
    advance(65 * MIN);
    const at = (await owner.req('GET', '/api/today')).body.doses[0].at;
    const r = await ayesha.req('POST', '/api/doses', { itemId: item.id, at, status: 'given' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ state: 'given', record: { by: 'Ayesha', status: 'given' } });
    const again = await owner.req('POST', '/api/doses', { itemId: item.id, at, status: 'given' });
    expect(again.status).toBe(409);
    expect(again.body.error).toMatchObject({
      code: 'dose_taken',
      by: 'Ayesha',
      message: 'Ayesha already recorded this at 8:05 AM.',
    });
  });

  it('FR-206: two phones at once: exactly one record', async () => {
    const { owner, ayesha, item, advance } = await circleWithInsulin();
    advance(65 * MIN);
    const at = (await owner.req('GET', '/api/today')).body.doses[0].at;
    const [a, b] = await Promise.all([
      owner.req('POST', '/api/doses', { itemId: item.id, at, status: 'given' }),
      ayesha.req('POST', '/api/doses', { itemId: item.id, at, status: 'given' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
  });

  it('FR-204: skip keeps the reason', async () => {
    const { owner, item, advance } = await circleWithInsulin();
    advance(65 * MIN);
    const at = (await owner.req('GET', '/api/today')).body.doses[0].at;
    const r = await owner.req('POST', '/api/doses', {
      itemId: item.id,
      at,
      status: 'skipped',
      reason: '  Dad refused  ',
    });
    expect(r.body).toMatchObject({
      state: 'skipped',
      record: { reason: 'Dad refused', givenAt: null },
    });
    const long = await owner.req('POST', '/api/doses', {
      itemId: item.id,
      at: (await owner.req('GET', '/api/today')).body.doses[1].at,
      status: 'skipped',
      reason: 'x'.repeat(81),
    });
    expect(long.status).toBe(400);
  });

  it('FR-205/CON-202: undo reopens the dose and keeps the record', async () => {
    const { owner, ayesha, item, advance } = await circleWithInsulin();
    advance(65 * MIN);
    const at = (await owner.req('GET', '/api/today')).body.doses[0].at;
    const rec = (await owner.req('POST', '/api/doses', { itemId: item.id, at, status: 'given' }))
      .body.record;
    const u = await ayesha.req('POST', `/api/doses/${rec.id}/undo`);
    expect(u.status).toBe(200);
    expect(u.body).toMatchObject({ state: 'due', record: null });
    expect((await owner.req('POST', `/api/doses/${rec.id}/undo`)).body.error.code).toBe(
      'record_gone',
    );
    const rows = await env.DB.prepare('SELECT undone_at FROM dose_record').all<{
      undone_at: string;
    }>();
    expect(rows.results).toHaveLength(1);
    expect(rows.results[0]!.undone_at).not.toBeNull();
    await expect(env.DB.prepare('DELETE FROM dose_record').run()).rejects.toThrow(/never deleted/);
    // It can be recorded again after the undo.
    expect(
      (await owner.req('POST', '/api/doses', { itemId: item.id, at, status: 'given' })).status,
    ).toBe(201);
  });

  it('FR-240: undo after the item was stopped succeeds and returns the dose, not dose_unknown', async () => {
    const { owner, item, advance } = await circleWithInsulin();
    advance(50 * MIN); // 07:50 Karachi: the 08:00 dose is given early
    const at = (await owner.req('GET', '/api/today')).body.doses[0].at;
    const rec = (await owner.req('POST', '/api/doses', { itemId: item.id, at, status: 'given' }))
      .body.record;
    // 07:52: stopped before 08:00. 002 FR-117 keeps the marked dose on the list, but only while
    // it has a record, so the undo below takes it off the schedule.
    advance(2 * MIN);
    const stop = await owner.req('DELETE', `/api/schedule/${item.id}`, { version: item.version });
    expect(stop.status).toBe(200);
    const u = await owner.req('POST', `/api/doses/${rec.id}/undo`);
    expect(u.status).toBe(200);
    expect(u.body).toMatchObject({
      itemId: item.id,
      name: 'Insulin',
      hhmm: '08:00',
      at,
      state: 'later',
      record: null,
    });
    const row = await env.DB.prepare('SELECT undone_at FROM dose_record WHERE id = ?')
      .bind(rec.id)
      .first<{ undone_at: string | null }>();
    expect(row!.undone_at).not.toBeNull();
    // The dose has left Today with the record that kept it there.
    expect((await owner.req('GET', '/api/today')).body.doses).toEqual([]);
  });

  it('FR-205 + 008 FR-707: undo works for 30 days, then the day is closed', async () => {
    const { owner, item, advance } = await circleWithInsulin();
    advance(65 * MIN);
    const at = (await owner.req('GET', '/api/today')).body.doses[0].at;
    const rec = (await owner.req('POST', '/api/doses', { itemId: item.id, at, status: 'given' }))
      .body.record;
    advance(31 * 24 * 60 * MIN);
    expect((await owner.req('POST', `/api/doses/${rec.id}/undo`)).body.error.code).toBe('too_old');
  });

  it('FR-211: given-at can be earlier today, not in the future or before the day', async () => {
    const { owner, item, advance } = await circleWithInsulin();
    advance(65 * MIN); // 08:05 Karachi = 03:05Z
    const at = (await owner.req('GET', '/api/today')).body.doses[0].at;
    const bad = async (givenAt: string) =>
      (await owner.req('POST', '/api/doses', { itemId: item.id, at, status: 'given', givenAt }))
        .status;
    expect(await bad('2026-12-06T04:00:00Z')).toBe(400); // future
    expect(await bad('2026-12-05T18:59:00Z')).toBe(400); // before Dad's midnight
    const r = await owner.req('POST', '/api/doses', {
      itemId: item.id,
      at,
      status: 'given',
      givenAt: '2026-12-06T02:50:00Z',
    });
    expect(r.body.record.givenAt).toBe('2026-12-06T02:50:00.000Z');
  });

  it('FR-212: a dose not on the schedule is refused', async () => {
    const { owner, item } = await circleWithInsulin();
    for (const at of ['2026-12-06T04:00:00Z', '2026-12-07T03:00:00Z']) {
      const r = await owner.req('POST', '/api/doses', { itemId: item.id, at, status: 'given' });
      expect(r.status).toBe(404);
      expect(r.body.error.code).toBe('dose_unknown');
    }
    // IMP-172: not an instant at all is refused as bad input.
    const bad = await owner.req('POST', '/api/doses', {
      itemId: item.id,
      at: 'nonsense',
      status: 'given',
    });
    expect(bad.status).toBe(400);
  });

  it('CON-201/002 FR-110: after 08:00 is given, moving it to 09:00 "from tomorrow" keeps today to one dose', async () => {
    const { owner, item, advance } = await circleWithInsulin();
    advance(65 * MIN);
    const at = (await owner.req('GET', '/api/today')).body.doses[0].at;
    await owner.req('POST', '/api/doses', { itemId: item.id, at, status: 'given' });
    const edit = { version: 1, name: 'Insulin', times: ['09:00', '20:00'], startsTomorrow: true };
    const r = await owner.req('PUT', `/api/schedule/${item.id}`, edit);
    expect(r.body).toMatchObject({ times: ['09:00', '20:00'], todayTimes: ['08:00', '20:00'] });
    expect(r.body.startsAt).toBe('2026-12-06T19:00:00.000Z'); // Dad's next midnight
    const states = (await owner.req('GET', '/api/today')).body.doses.map(
      (d: { hhmm: string; state: string }) => [d.hhmm, d.state],
    );
    expect(states).toEqual([
      ['08:00', 'given'],
      ['20:00', 'later'],
    ]);
    advance(24 * 60 * MIN);
    const tomorrow = (await owner.req('GET', '/api/today')).body.doses.map(
      (d: { hhmm: string }) => d.hhmm,
    );
    expect(tomorrow).toEqual(['09:00', '20:00']);
    expect((await owner.req('GET', '/api/schedule')).body.items[0].startsAt).toBeNull();
  });

  it('CON-201 + 002 FR-139: "start now" keeps the given 08:00, and 09:00 is that same dose', async () => {
    const { owner, item, advance } = await circleWithInsulin();
    advance(65 * MIN);
    const at = (await owner.req('GET', '/api/today')).body.doses[0].at;
    await owner.req('POST', '/api/doses', { itemId: item.id, at, status: 'given' });
    await owner.req('PUT', `/api/schedule/${item.id}`, {
      version: 1,
      name: 'Insulin',
      times: ['09:00', '20:00'],
    });
    const states = (await owner.req('GET', '/api/today')).body.doses.map(
      (d: { hhmm: string; state: string }) => [d.hhmm, d.state],
    );
    // D-029: moving 08:00 to 09:00 after it was given does not add a second dose today.
    expect(states).toEqual([
      ['08:00', 'given'],
      ['20:00', 'later'],
    ]);
  });

  it('FR-116-style: today and doses need a session', async () => {
    await circleWithInsulin();
    const stranger = new Phone('198.51.100.9');
    expect((await stranger.req('GET', '/api/today')).status).toBe(401);
    expect((await stranger.req('POST', '/api/doses', {})).status).toBe(401);
    expect((await stranger.req('GET', '/api/live')).status).toBe(401);
  });
});

describe('CK-33 live hub', () => {
  it('FR-208: an open socket hears "changed" after a write', async () => {
    const { owner, item, advance } = await circleWithInsulin();
    advance(65 * MIN);
    const circleId = (await env.DB.prepare('SELECT id FROM circle').first<{ id: string }>())!.id;
    const stub = env.HUB.get(env.HUB.idFromName(circleId));
    const res = await stub.fetch('https://hub/live', { headers: { Upgrade: 'websocket' } });
    expect(res.status).toBe(101);
    const ws = res.webSocket!;
    ws.accept();
    const got = new Promise<string>((resolve) =>
      ws.addEventListener('message', (e) => resolve(String(e.data))),
    );
    const at = (await owner.req('GET', '/api/today')).body.doses[0].at;
    await owner.req('POST', '/api/doses', { itemId: item.id, at, status: 'given' });
    expect(JSON.parse(await got)).toEqual({ type: 'changed' });
    ws.close();
  });

  it('FR-221: the tab that made the change is not told; other tabs are', async () => {
    const { owner, item, advance } = await circleWithInsulin();
    advance(65 * MIN);
    const circleId = (await env.DB.prepare('SELECT id FROM circle').first<{ id: string }>())!.id;
    const stub = env.HUB.get(env.HUB.idFromName(circleId));
    const open = async (id: string) => {
      const res = await stub.fetch(`https://hub/live?id=${id}`, {
        headers: { Upgrade: 'websocket' },
      });
      const ws = res.webSocket!;
      ws.accept();
      const heard: string[] = [];
      ws.addEventListener('message', (e) => {
        heard.push(String(e.data));
      });
      return { ws, heard };
    };
    const mine = await open('tab-aaaa-1111');
    const other = await open('tab-bbbb-2222');
    const at = (await owner.req('GET', '/api/today')).body.doses[0].at;
    const r = await owner.req(
      'POST',
      '/api/doses',
      { itemId: item.id, at, status: 'given' },
      { 'X-Live-Id': 'tab-aaaa-1111' },
    );
    expect(r.status).toBe(201);
    // The reply carries the saved dose, so the tab can show it without a reload.
    expect(r.body).toMatchObject({ itemId: item.id, record: { status: 'given' } });
    await expect.poll(() => other.heard.length).toBe(1);
    // A later message to everyone proves the first one would have reached "mine" by now.
    await stub.fetch('https://hub/notify', { method: 'POST' });
    await expect.poll(() => mine.heard.length).toBe(1);
    expect(other.heard).toHaveLength(2);
    mine.ws.close();
    other.ws.close();
  });
});
