// Owner's decisions of 2026-12-24: which name and dose text a dose shows after an edit (002 FR-109,
// D-045), and that stopping an item changes nothing that has already come due (002 FR-134, D-046).
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { exportFiles } from '../../src/shared/export';
import { sweep } from '../../src/worker/lib/alerts';
import { setOutbound } from '../../src/worker/lib/outbound';
import { MIN, freezeClock, setupCircle, type Phone } from './helpers';

const D5 = '2026-12-05';
const D6 = '2026-12-06';
const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+05:00`).toISOString();

/** Dad in Karachi with insulin, 10 units, at 8:00 every day from 5 Dec; it is 8:40 on 6 Dec. */
async function world() {
  let now = Date.parse(at(D5, '07:00'));
  const advance = freezeClock(now);
  const c = await setupCircle();
  const item = (
    await c.owner.req('POST', '/api/schedule', {
      kind: 'insulin',
      name: 'Lantus',
      doseText: '10 units',
      times: ['08:00'],
    })
  ).body;
  const to = (iso: string) => {
    advance(Date.parse(iso) - now);
    now = Date.parse(iso);
    return now;
  };
  to(at(D6, '08:40'));
  return { ...c, id: item.id as string, to };
}
const change = (p: Phone, id: string, more: object = {}) =>
  p.req('PUT', `/api/schedule/${id}`, {
    version: 1,
    startsTomorrow: false,
    kind: 'insulin',
    name: 'Tresiba',
    doseText: '12 units',
    times: ['08:00'],
    ...more,
  });
const mark = (p: Phone, id: string, more: object) =>
  p.req('POST', '/api/doses', { itemId: id, at: at(D6, '08:00'), ...more });
const today = async (p: Phone) => (await p.req('GET', '/api/today')).body.doses[0];
const day = async (p: Phone, date: string) => (await p.req('GET', `/api/history/${date}`)).body;
const OLD = { name: 'Lantus', doseText: '10 units' };
const NEW = { name: 'Tresiba', doseText: '12 units' };

describe('CK-286 002 FR-109 (D-045) the text a dose shows after an edit', () => {
  it('FR-109: an open overdue dose shows the name and dose text in force now; yesterday does not change', async () => {
    const { owner, id } = await world();
    expect(await today(owner)).toMatchObject(OLD);
    expect((await change(owner, id)).status).toBe(200);
    expect(await today(owner)).toMatchObject({ ...NEW, hhmm: '08:00', state: 'overdue' });
    expect((await day(owner, D5)).doses).toMatchObject([OLD]);
  });

  it('FR-109: a dose marked before the edit keeps what it was given under', async () => {
    const { owner, id, to } = await world();
    expect((await mark(owner, id, { status: 'given' })).status).toBe(201);
    to(at(D6, '08:41'));
    await change(owner, id);
    expect(await today(owner)).toMatchObject(OLD);
    expect((await day(owner, D6)).log[0]).toMatchObject({ name: 'Lantus' });
  });

  it('FR-109: a dose given after the edit is on the record with the new text, and stays so', async () => {
    const { owner, id, to } = await world();
    await change(owner, id);
    to(at(D6, '08:45'));
    const given = await mark(owner, id, { status: 'given' });
    expect(given.body).toMatchObject(NEW);
    to(at('2026-12-08', '12:00'));
    const d = await day(owner, D6);
    expect(d.doses[0]).toMatchObject(NEW);
    expect(d.log[0]).toMatchObject({ name: 'Tresiba' });
    const activity = (await owner.req('GET', '/api/history/activity')).body.entries;
    expect(activity.find((e: { kind: string }) => e.kind === 'dose').name).toBe('Tresiba');
  });

  it('FR-109: given before the edit but marked after it, with its real time, shows the old text', async () => {
    const { owner, id, to } = await world();
    await change(owner, id);
    to(at(D6, '09:00'));
    await mark(owner, id, { status: 'given', givenAt: at(D6, '08:05') });
    expect(await today(owner)).toMatchObject(OLD);
  });

  it('FR-109: skipped after the edit shows the new text; undone, it is open with the new text', async () => {
    const { owner, id } = await world();
    await change(owner, id);
    const r = await mark(owner, id, { status: 'skipped', reason: 'Dad refused' });
    expect(r.body).toMatchObject(NEW);
    const back = await owner.req('POST', `/api/doses/${r.body.record.id}/undo`);
    expect(back.status).toBe(200);
    expect(await today(owner)).toMatchObject({ ...NEW, record: null });
  });

  it('FR-109: an edit that starts tomorrow, or is made the next day, does not touch today’s dose', async () => {
    const { owner, id, to } = await world();
    await change(owner, id, { startsTomorrow: true });
    expect(await today(owner)).toMatchObject(OLD);
    to(at('2026-12-07', '09:00'));
    expect((await day(owner, D6)).doses).toMatchObject([OLD]);
    expect(await today(owner)).toMatchObject(NEW);
    // The unmarked dose of the 6th, marked a day late: still what was in force on the 6th.
    await mark(owner, id, { status: 'skipped', reason: 'Not given' });
    expect((await day(owner, D6)).doses).toMatchObject([OLD]);
  });

  it('FR-109: a dose still to come shows the text it will be given under', async () => {
    const { owner, id } = await world();
    await change(owner, id, { times: ['08:00', '20:00'] });
    const doses = (await owner.req('GET', '/api/today')).body.doses;
    expect(doses).toMatchObject([
      { ...NEW, hhmm: '08:00' },
      { ...NEW, hhmm: '20:00' },
    ]);
  });

  it('FR-109, 005 FR-404: the next alert for the open dose names the new medicine', async () => {
    const { owner, id, to } = await world();
    const said: string[] = [];
    setOutbound(async (_url, init) => {
      said.push(JSON.parse(String(init?.body)).text as string);
      return Response.json({ ok: true });
    });
    await owner.req('POST', '/api/alerts/telegram', { chatId: '-1001234', chatTitle: 'Dad care' });
    await change(owner, id);
    said.length = 0;
    await sweep(env, to(at(D6, '09:00')));
    expect(said.join()).toContain('Tresiba');
    expect(said.join()).not.toContain('Lantus');
  });

  it('FR-109: the report and the export say the same as the day', async () => {
    const { owner, id, to } = await world();
    await change(owner, id);
    to(at('2026-12-07', '07:00'));
    const rep = (await owner.req('GET', `/api/report?from=${D5}&to=${D6}`)).body;
    expect(rep.notMarked).toMatchObject([
      { date: D5, ...OLD },
      { date: D6, ...NEW },
    ]);
    const files = exportFiles((await owner.req('GET', '/api/export?year=2026')).body);
    const lines = files.find((f) => f.name === 'doses.csv')!.text.split('\n');
    expect(lines.find((l) => l.includes(`${D5},08:00`))).toContain('Lantus,insulin,10 units');
    expect(lines.find((l) => l.includes(`${D6},08:00`))).toContain('Tresiba,insulin,12 units');
  });
});

describe('CK-270 002 FR-134 (D-046) stopping an item never changes the past', () => {
  it('FR-134: doses already due stay on the record as not marked, and can still be marked', async () => {
    const { owner, id, to } = await world();
    expect((await owner.req('DELETE', `/api/schedule/${id}`, { version: 1 })).status).toBe(200);
    expect(await today(owner)).toMatchObject({ ...OLD, state: 'overdue', record: null });
    to(at('2026-12-08', '09:00'));
    expect((await owner.req('GET', '/api/today')).body.doses).toEqual([]);
    for (const date of [D5, D6]) {
      expect((await day(owner, date)).doses).toMatchObject([{ ...OLD, record: null }]);
    }
    expect((await day(owner, '2026-12-07')).doses).toEqual([]); // nothing after the stop
    const rep = (await owner.req('GET', `/api/report?from=${D5}&to=2026-12-07`)).body;
    expect(rep.notMarked).toHaveLength(2);
    const r = await mark(owner, id, { status: 'given', givenAt: at(D6, '08:10') });
    expect(r.status).toBe(201);
    expect((await day(owner, D6)).doses[0].record).toMatchObject({ status: 'given' });
  });
});
