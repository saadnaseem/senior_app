// 002 FR-139 (D-029), audit 2026-12-10 finding H1: moving the time of a dose already given or
// skipped today, starting now, never adds a second open dose today (and so never alerts).
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { movesToday } from '../../src/shared/schedule';
import { sweep } from '../../src/worker/lib/alerts';
import { setOutbound } from '../../src/worker/lib/outbound';
import { MIN, freezeClock, setupCircle } from './helpers';

type D = {
  hhmm: string;
  name: string;
  record: { status: string } | null;
  movedTo: unknown;
  movedFrom?: unknown;
};
const today = async (p: { req: (m: string, u: string) => Promise<{ body: { doses: D[] } }> }) =>
  (await p.req('GET', '/api/today')).body.doses;

async function insulinAt(start: string, time: string) {
  const advance = freezeClock(Date.parse(start));
  const c = await setupCircle();
  const item = (
    await c.owner.req('POST', '/api/schedule', { kind: 'insulin', name: 'Insulin', times: [time] })
  ).body;
  return { ...c, item, advance };
}

const edit = (
  owner: { req: (m: string, u: string, b?: unknown) => Promise<{ status: number }> },
  id: string,
  version: number,
  name: string,
  times: string[],
) =>
  owner.req('PUT', `/api/schedule/${id}`, {
    version,
    startsTomorrow: false,
    kind: 'insulin',
    name,
    times,
  });

describe('FR-139 a moved time is the same dose', () => {
  it('FR-139: the audit case: 11:30 PM given, retimed to 11:31 PM and renamed → one dose', async () => {
    // 6 Dec 23:00 in Karachi; insulin at 23:30.
    const { owner, item, advance } = await insulinAt('2026-12-06T18:00:00Z', '23:30');
    advance(35 * MIN); // 23:35
    const [d] = (await owner.req('GET', '/api/today')).body.doses;
    await owner.req('POST', '/api/doses', { itemId: item.id, at: d.at, status: 'given' });
    advance(5 * MIN); // 23:40
    expect((await edit(owner, item.id, 1, 'Night insulin', ['23:31'])).status).toBe(200);
    const doses = await today(owner);
    expect(doses).toHaveLength(1);
    expect(doses[0]).toMatchObject({
      hhmm: '23:30',
      record: { status: 'given' },
      movedTo: { hhmm: '23:31', name: 'Night insulin' },
    });
  });

  it('FR-139: moved to a time still ahead, no open dose appears and no alert is sent', async () => {
    // 7 Dec 00:30 in Karachi; insulin at 01:00.
    const { owner, item, advance } = await insulinAt('2026-12-06T19:30:00Z', '01:00');
    advance(40 * MIN); // 01:10
    const [d] = (await owner.req('GET', '/api/today')).body.doses;
    await owner.req('POST', '/api/doses', { itemId: item.id, at: d.at, status: 'given' });
    expect((await edit(owner, item.id, 1, 'Insulin', ['03:30'])).status).toBe(200);
    const doses = await today(owner);
    expect(doses.map((x) => x.hhmm)).toEqual(['01:00']);
    expect(doses[0]!.movedTo).toMatchObject({ hhmm: '03:30' });
    // Telegram connected: two hours past the new time, still nothing is sent.
    const sent: string[] = [];
    setOutbound(async (url) => {
      sent.push(url);
      return Response.json({ ok: true });
    });
    await owner.req('POST', '/api/alerts/telegram', { chatId: '-1001234', chatTitle: 'Dad care' });
    sent.length = 0;
    const t0 = Date.parse('2026-12-06T19:30:00Z') + 40 * MIN;
    // 03:30 is 140 minutes after 01:10: sweep at due, overdue, and up to two hours after.
    for (const m of [140, 170, 200, 260]) await sweep(env, t0 + m * MIN);
    expect(sent.filter((u) => u.includes('/sendMessage'))).toEqual([]);
  });

  it('FR-139: moved twice in a day still counts once', async () => {
    const { owner, item, advance } = await insulinAt('2026-12-06T19:30:00Z', '01:00');
    advance(40 * MIN);
    const [d] = (await owner.req('GET', '/api/today')).body.doses;
    await owner.req('POST', '/api/doses', { itemId: item.id, at: d.at, status: 'given' });
    await edit(owner, item.id, 1, 'Insulin', ['03:30']);
    advance(5 * MIN);
    expect((await edit(owner, item.id, 2, 'Insulin', ['04:00'])).status).toBe(200);
    const doses = await today(owner);
    expect(doses.map((x) => x.hhmm)).toEqual(['01:00']);
    expect(doses[0]!.movedTo).toMatchObject({ hhmm: '04:00' });
  });

  it('FR-139: a time added beside the given one is a real second dose', async () => {
    const { owner, item, advance } = await insulinAt('2026-12-06T19:30:00Z', '01:00');
    advance(40 * MIN);
    const [d] = (await owner.req('GET', '/api/today')).body.doses;
    await owner.req('POST', '/api/doses', { itemId: item.id, at: d.at, status: 'given' });
    await edit(owner, item.id, 1, 'Insulin', ['01:00', '03:30']);
    const doses = await today(owner);
    expect(doses.map((x) => x.hhmm)).toEqual(['01:00', '03:30']);
    expect(doses[0]!.movedTo).toBeNull();
    expect(doses[1]!.record).toBeNull();
  });

  it('FR-139: undoing a moved dose leaves one open dose, at the moved time', async () => {
    const { owner, item, advance } = await insulinAt('2026-12-06T19:30:00Z', '01:00');
    advance(40 * MIN);
    const [d] = (await owner.req('GET', '/api/today')).body.doses;
    const given = await owner.req('POST', '/api/doses', {
      itemId: item.id,
      at: d.at,
      status: 'given',
    });
    await edit(owner, item.id, 1, 'Insulin', ['03:30']);
    await owner.req('POST', `/api/doses/${given.body.record.id}/undo`);
    const doses = await today(owner);
    // IMP-285: one dose was meant, so one is open; it still says it was marked and undone.
    expect(doses.map((x) => [x.hhmm, x.record])).toEqual([['03:30', null]]);
    expect(doses[0]).toMatchObject({
      movedFrom: { hhmm: '01:00' },
      undone: { status: 'given', by: 'Omar' },
    });
  });

  it('FR-139: an overdue unmarked dose moved ahead is one open dose and alerts only at the new time', async () => {
    const { owner, item, advance } = await insulinAt('2026-12-06T19:30:00Z', '01:00');
    advance(70 * MIN); // 01:40, overdue
    const old = (await owner.req('GET', '/api/today')).body.doses[0];
    const sent: string[] = [];
    setOutbound(async (url, init) => {
      if (url.includes('/sendMessage')) sent.push(String(init?.body));
      return Response.json({ ok: true });
    });
    await owner.req('POST', '/api/alerts/telegram', { chatId: '-1001234', chatTitle: 'Dad care' });
    sent.length = 0;
    expect((await edit(owner, item.id, 1, 'Insulin', ['03:00'])).status).toBe(200);
    const doses = await today(owner);
    expect(doses.map((x) => x.hhmm)).toEqual(['03:00']);
    expect(doses[0]).toMatchObject({ record: null, movedFrom: { hhmm: '01:00' } });
    // 01:45 to 02:55: the old time would have alerted (overdue, 1 hour); now nothing does.
    const t0 = Date.parse('2026-12-06T19:30:00Z') + 70 * MIN;
    for (const m of [5, 20, 50, 75]) await sweep(env, t0 + m * MIN);
    expect(sent).toEqual([]);
    await sweep(env, t0 + 80 * MIN); // 03:00
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('3:00 AM');
    // A phone still showing the old row cannot mark a second dose.
    const stale = await owner.req('POST', '/api/doses', {
      itemId: item.id,
      at: old.at,
      status: 'given',
    });
    expect(stale.status).toBe(404);
    // Giving the new one leaves nothing open.
    advance(85 * MIN); // 03:05
    const [d] = (await owner.req('GET', '/api/today')).body.doses;
    await owner.req('POST', '/api/doses', { itemId: item.id, at: d.at, status: 'given' });
    const after = await today(owner);
    expect(after.map((x) => [x.hhmm, x.record?.status])).toEqual([['03:00', 'given']]);
  });
});

// PR #24 review: 08:00 (03:00Z in Karachi) given, then moved to 10:00 at 09:00.
describe('FR-139 later edits after a marked dose was moved', () => {
  async function movedToTen() {
    const w = await insulinAt('2026-12-06T02:00:00Z', '08:00');
    w.advance(65 * MIN); // 08:05
    const [d] = (await w.owner.req('GET', '/api/today')).body.doses;
    await w.owner.req('POST', '/api/doses', { itemId: w.item.id, at: d.at, status: 'given' });
    w.advance(55 * MIN); // 09:00
    expect((await edit(w.owner, w.item.id, 1, 'Insulin', ['10:00'])).status).toBe(200);
    w.advance(5 * MIN); // 09:05
    return w;
  }

  it('FR-139: a later rename keeps the move: still one dose, under the new name', async () => {
    const { owner, item } = await movedToTen();
    expect((await edit(owner, item.id, 2, 'Lantus', ['10:00'])).status).toBe(200);
    const doses = await today(owner);
    expect(doses.map((x) => x.hhmm)).toEqual(['08:00']);
    expect(doses[0]!.movedTo).toMatchObject({ hhmm: '10:00', name: 'Lantus' });
  });

  it('FR-139: a time added after the move is still a real dose', async () => {
    const { owner, item } = await movedToTen();
    expect((await edit(owner, item.id, 2, 'Insulin', ['10:00', '20:00'])).status).toBe(200);
    expect((await today(owner)).map((x) => x.hhmm)).toEqual(['08:00', '20:00']);
  });

  it('FR-139: moved away and back still counts once', async () => {
    const { owner, item, advance } = await movedToTen();
    await edit(owner, item.id, 2, 'Insulin', ['11:00']);
    advance(5 * MIN);
    expect((await edit(owner, item.id, 3, 'Insulin', ['10:00'])).status).toBe(200);
    const doses = await today(owner);
    expect(doses.map((x) => x.hhmm)).toEqual(['08:00']);
    expect(doses[0]!.movedTo).toMatchObject({ hhmm: '10:00' });
  });

  it('FR-139: a time the dose moved on from, added again later, is a new dose', async () => {
    const { owner, item, advance } = await movedToTen();
    await edit(owner, item.id, 2, 'Insulin', ['11:00']);
    advance(5 * MIN);
    expect((await edit(owner, item.id, 3, 'Insulin', ['10:00', '11:00'])).status).toBe(200);
    const doses = await today(owner);
    expect(doses.map((x) => x.hhmm)).toEqual(['08:00', '10:00']);
    expect(doses[0]!.movedTo).toMatchObject({ hhmm: '11:00' });
  });

  it('FR-139: the question pairs a passed new time the way the list does', async () => {
    const start = Date.parse('2026-12-06T02:00:00Z');
    const { owner, item, advance } = await insulinAt('2026-12-06T02:00:00Z', '08:00');
    advance(65 * MIN);
    const [d] = (await owner.req('GET', '/api/today')).body.doses;
    await owner.req('POST', '/api/doses', { itemId: item.id, at: d.at, status: 'given' });
    advance(55 * MIN); // 09:00
    const next = ['07:00', '10:00'];
    const said = movesToday(['08:00'], next, ['08:00'], start + 120 * MIN, 'Asia/Karachi');
    expect((await edit(owner, item.id, 1, 'Insulin', next)).status).toBe(200);
    const doses = await today(owner);
    expect(doses.filter((x) => !x.record).map((x) => x.hhmm)).toEqual(said.added);
    expect(said.added).toEqual(['10:00']);
    expect(doses[0]!.movedTo).toMatchObject({ hhmm: '07:00' });
  });
});

// IMP-297: 08:00 overdue and unmarked, moved to 10:00, then to 11:00.
describe('FR-139 an open dose moved twice, then its middle time added again', () => {
  async function movedTwice() {
    const w = await insulinAt('2026-12-06T02:00:00Z', '08:00');
    w.advance(120 * MIN); // 09:00
    expect((await edit(w.owner, w.item.id, 1, 'Insulin', ['10:00'])).status).toBe(200);
    w.advance(5 * MIN);
    expect((await edit(w.owner, w.item.id, 2, 'Insulin', ['11:00'])).status).toBe(200);
    w.advance(5 * MIN); // 09:10
    return w;
  }

  it('FR-139: the added 10:00 is a real dose beside the moved one', async () => {
    const { owner, item } = await movedTwice();
    expect((await today(owner)).map((x) => x.hhmm)).toEqual(['11:00']);
    expect((await edit(owner, item.id, 3, 'Insulin', ['10:00', '11:00'])).status).toBe(200);
    const doses = await today(owner);
    expect(doses.map((x) => x.hhmm)).toEqual(['10:00', '11:00']);
    expect(doses[0]!.movedFrom).toBeUndefined();
    expect(doses[1]!.movedFrom).toMatchObject({ hhmm: '08:00' });
  });

  it('FR-139: moved back to 10:00 instead, it is still one dose', async () => {
    const { owner, item } = await movedTwice();
    expect((await edit(owner, item.id, 3, 'Insulin', ['10:00'])).status).toBe(200);
    const doses = await today(owner);
    expect(doses.map((x) => x.hhmm)).toEqual(['10:00']);
    expect(doses[0]!.movedFrom).toMatchObject({ hhmm: '08:00' });
  });
});
