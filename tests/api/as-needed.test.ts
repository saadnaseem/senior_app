// 013 FR-1301 to FR-1308 (D-031): as-needed medicines.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { asNeededCheck, checkText, limitsText } from '../../src/shared/asNeeded';
import { summaryText } from '../../src/shared/summary';
import { sweep } from '../../src/worker/lib/alerts';
import { MIN, Phone, freezeClock, joinAs, setupCircle } from './helpers';

const H = 60 * MIN;
// 07:00 in Karachi (UTC+5).
const START = Date.parse('2026-12-06T02:00:00Z');
const Z = 'Asia/Karachi';

async function family(asNeeded = { gapHours: 4 as number | null, maxPerDay: 3 as number | null }) {
  const advance = freezeClock(START);
  const c = await setupCircle();
  const r = await c.owner.req('POST', '/api/schedule', {
    kind: 'medicine',
    name: 'Paracetamol',
    doseText: '500 mg',
    times: [],
    asNeeded,
  });
  const ayesha = new Phone('203.0.113.2');
  await joinAs(ayesha, c.token, { newName: 'Ayesha' });
  return { ...c, item: r.body, status: r.status, ayesha, advance };
}

const give = (p: Phone, itemId: string, extra: object = {}) =>
  p.req('POST', '/api/measurements', { kind: 'custom', itemId, value: null, ...extra });
const prn = async (p: Phone) =>
  ((await p.req('GET', '/api/today')).body.logs as { name: string; asNeeded?: unknown }[]).find(
    (l) => l.name === 'Paracetamol',
  ) as {
    name: string;
    doseText: string;
    asNeeded: { gapHours: number; maxPerDay: number; recent: { takenAt: string; by: string }[] };
    entries: { takenAt: string; by: string }[];
  };

describe('FR-1301/FR-1302 an as-needed medicine on the schedule', () => {
  it('FR-1301: a medicine with no times needs asNeeded; insulin and BP cannot be as needed', async () => {
    const { owner, item, status } = await family();
    expect(status).toBe(201);
    expect(item.asNeeded).toEqual({ gapHours: 4, maxPerDay: 3 });
    expect(item.times).toEqual([]);
    const plain = await owner.req('POST', '/api/schedule', {
      kind: 'medicine',
      name: 'Pills',
      times: [],
    });
    expect(plain.status).toBe(400);
    for (const kind of ['insulin', 'bp']) {
      const r = await owner.req('POST', '/api/schedule', {
        kind,
        name: 'X',
        times: [],
        asNeeded: { gapHours: null, maxPerDay: null },
      });
      expect(r.status).toBe(400);
    }
    const bad = await owner.req('POST', '/api/schedule', {
      kind: 'medicine',
      name: 'Y',
      times: [],
      asNeeded: { gapHours: 30, maxPerDay: null },
    });
    expect(bad.status).toBe(400);
  });

  it('FR-1302: no dose rows, no band, no alerts', async () => {
    const { owner, advance } = await family();
    const today = (await owner.req('GET', '/api/today')).body;
    expect(today.doses).toEqual([]);
    advance(12 * H);
    const r = await sweep(env);
    expect(r.telegram + r.push).toBe(0);
  });

  it('FR-1307: limits edit and are logged; set times and as needed do not switch', async () => {
    const { owner, item } = await family();
    const r = await owner.req('PUT', `/api/schedule/${item.id}`, {
      version: item.version,
      name: 'Paracetamol',
      doseText: '1 g',
      times: [],
      asNeeded: { gapHours: 6, maxPerDay: null },
    });
    expect(r.status).toBe(200);
    expect(r.body.asNeeded).toEqual({ gapHours: 6, maxPerDay: null });
    const sw = await owner.req('PUT', `/api/schedule/${item.id}`, {
      version: r.body.version,
      name: 'Paracetamol',
      times: ['08:00'],
    });
    expect(sw.status).toBe(400);
    expect(sw.body.error.message).toContain('Stop it and add it again');
    const ch = (await owner.req('GET', '/api/schedule/changes')).body;
    const text = JSON.stringify(ch);
    expect(text).toContain('At least 6 hours apart');
  });
});

describe('FR-1303 to FR-1306 giving it', () => {
  it('FR-1303/FR-1304: given shows last given by whom, and an entry under its name', async () => {
    const { ayesha, owner, item, advance } = await family();
    advance(7 * H + 10 * MIN); // 2:10 PM
    expect((await give(ayesha, item.id)).status).toBe(201);
    const l = await prn(owner);
    expect(l.doseText).toBe('500 mg');
    expect(l.asNeeded.recent).toEqual([{ takenAt: '2026-12-06T09:10:00.000Z', by: 'Ayesha' }]);
    expect(l.entries).toHaveLength(1);
  });

  it('FR-1305/FR-1306: too soon asks first (409 naming the last), then confirmed saves', async () => {
    const { ayesha, owner, item, advance } = await family();
    advance(7 * H + 10 * MIN);
    await give(ayesha, item.id);
    advance(110 * MIN); // 4:00 PM
    const r = await give(owner, item.id);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('as_needed_check');
    expect(r.body.error.message).toBe(
      'Paracetamol: Ayesha gave it at 2:10 PM. At least 4 hours apart: next from 6:10 PM.',
    );
    expect((await give(owner, item.id, { confirmed: true })).status).toBe(201);
    expect((await prn(owner)).entries).toHaveLength(2);
  });

  it('FR-1305: the daily limit asks first; a removed dose no longer counts', async () => {
    const { owner, item, advance } = await family({ gapHours: null, maxPerDay: 2 });
    advance(2 * H);
    await give(owner, item.id);
    advance(2 * H);
    await give(owner, item.id);
    advance(2 * H);
    const r = await give(owner, item.id);
    expect(r.status).toBe(409);
    expect(r.body.error.message).toContain('the limit is 2 a day');
    const last = (await prn(owner)).entries.at(-1) as unknown as { id: string };
    await owner.req('DELETE', `/api/measurements/${last.id}`);
    expect((await give(owner, item.id)).status).toBe(201);
  });

  it('FR-1306: no gap set, two phones a minute apart: the second is asked', async () => {
    const { owner, ayesha, item, advance } = await family({ gapHours: null, maxPerDay: null });
    advance(3 * H);
    expect((await give(owner, item.id)).status).toBe(201);
    advance(MIN);
    const r = await give(ayesha, item.id);
    expect(r.status).toBe(409);
    expect(r.body.error.message).toContain('Check it has not already been given');
    advance(H);
    expect((await give(ayesha, item.id)).status).toBe(201);
  });

  it('FR-1305: a dose late last night counts after midnight ("yesterday")', async () => {
    const { owner, item, advance } = await family();
    advance(16 * H + 30 * MIN); // 11:30 PM
    await give(owner, item.id);
    advance(90 * MIN); // 1:00 AM
    const r = await give(owner, item.id);
    expect(r.status).toBe(409);
    expect(r.body.error.message).toContain('Omar gave it yesterday at 11:30 PM');
    expect((await prn(owner)).asNeeded.recent).toHaveLength(1);
  });

  it('FR-1305: a picked earlier time is checked against the dose after it', async () => {
    const { owner, item, advance } = await family();
    advance(8 * H); // 3:00 PM
    await give(owner, item.id);
    const r = await give(owner, item.id, { takenAt: '2026-12-06T08:00:00.000Z' }); // 1:00 PM
    expect(r.status).toBe(409);
  });

  it('FR-1304: a number is refused; a scheduled medicine takes no entries', async () => {
    const { owner, item } = await family();
    expect((await give(owner, item.id, { value: 2 })).status).toBe(400);
    const pills = (
      await owner.req('POST', '/api/schedule', { kind: 'medicine', name: 'P', times: ['08:00'] })
    ).body;
    expect((await give(owner, pills.id)).status).toBe(404);
  });
});

describe('IMP-186/IMP-187 the check cannot be got round', () => {
  it('IMP-186 (FR-1306): two phones giving it at the same moment: one saves, the other is asked', async () => {
    const { owner, item, ayesha } = await family();
    const [a, b] = await Promise.all([give(owner, item.id), give(ayesha, item.id)]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect((await prn(owner)).entries).toHaveLength(1);
  });

  it('IMP-187 (FR-1306): moving a dose next to another one asks first; confirmed saves', async () => {
    const { owner, item, advance } = await family();
    expect((await give(owner, item.id)).status).toBe(201); // 07:00
    advance(5 * H);
    const second = await give(owner, item.id); // 12:00, past the 4 h gap
    expect(second.status).toBe(201);
    const moveTo = new Date(START + 1 * H).toISOString(); // 08:00, 1 h after the first
    const body = { kind: 'custom', itemId: item.id, value: null, takenAt: moveTo };
    const r = await owner.req('PUT', `/api/measurements/${second.body.id}`, body);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('as_needed_check');
    const ok = await owner.req('PUT', `/api/measurements/${second.body.id}`, {
      ...body,
      confirmed: true,
    });
    expect(ok.status).toBe(200);
    // A note-only edit keeps the time and is not asked again.
    const note = await owner.req('PUT', `/api/measurements/${ok.body.id}`, {
      kind: 'custom',
      itemId: item.id,
      value: null,
      note: 'after lunch',
    });
    expect(note.status).toBe(200);
  });
});

describe('FR-1308 and the words', () => {
  it('limitsText and checkText read plainly', () => {
    expect(limitsText({ gapHours: 4, maxPerDay: 4 })).toBe(
      'At least 4 hours apart · at most 4 a day',
    );
    expect(limitsText({ gapHours: null, maxPerDay: 1 })).toBe('At most 1 a day');
    expect(limitsText({ gapHours: null, maxPerDay: null })).toBe('No limits');
    const c = asNeededCheck(
      { gapHours: 1, maxPerDay: null },
      [{ takenAt: '2026-12-06T09:10:00Z', by: 'Ayesha' }],
      Date.parse('2026-12-06T09:40:00Z'),
      () => true,
    )!;
    expect(checkText(c, Date.parse('2026-12-06T09:40:00Z'), Z)).toBe(
      'Ayesha gave it at 2:10 PM. At least 1 hour apart: next from 3:10 PM.',
    );
  });

  it('FR-1308: the evening summary lists as-needed doses', async () => {
    const { owner, item, advance } = await family();
    advance(7 * H + 10 * MIN);
    await give(owner, item.id);
    advance(5 * H);
    await give(owner, item.id);
    const today = (await owner.req('GET', '/api/today')).body;
    const text = summaryText({
      recipientName: 'Dad',
      date: today.date,
      zone: Z,
      now: Date.parse(today.now),
      doses: today.doses,
      bp: today.bp,
      urine: today.urine,
      urineTotalMl: today.urineTotalMl,
      logs: today.logs,
      appUrl: null,
    });
    expect(text).toContain('Paracetamol (as needed): given at 2:10 PM, 7:10 PM');
    expect(text).not.toContain('done at');
  });

  it('FR-1304: the doctor report and History list as-needed doses as given', async () => {
    const { owner, item, advance } = await family();
    advance(7 * H + 10 * MIN);
    await give(owner, item.id);
    const rep = (await owner.req('GET', '/api/report?from=2026-12-06&to=2026-12-06')).body;
    expect(rep.custom).toEqual([
      expect.objectContaining({ name: 'Paracetamol', given: true, points: [expect.anything()] }),
    ]);
    expect(rep.doses?.items ?? []).not.toContainEqual(
      expect.objectContaining({ name: 'Paracetamol' }),
    );
    const day = (await owner.req('GET', '/api/history/2026-12-06')).body;
    expect(JSON.stringify(day.logs)).toContain('Paracetamol');
  });

  it('FR-738: the log and All activity say "given", under Doses and not Other readings', async () => {
    const { owner, item, advance } = await family();
    advance(7 * H + 10 * MIN);
    await give(owner, item.id, { note: 'headache' });
    const other = await owner.req('POST', '/api/schedule', {
      kind: 'custom',
      name: 'Walk',
      times: [],
    });
    await owner.req('POST', '/api/measurements', {
      kind: 'custom',
      itemId: other.body.id,
      value: null,
    });
    const values = async (path: string, key: 'log' | 'entries') =>
      ((await owner.req('GET', path)).body[key] as { value?: string }[])
        .map((e) => e.value)
        .filter(Boolean);
    const dose = 'Paracetamol (as needed): given (“headache”)';
    expect((await values('/api/history/2026-12-06', 'log')).sort()).toEqual([dose, 'Walk: Done']);
    const feed = '/api/history/activity';
    expect((await values(feed, 'entries')).sort()).toEqual([dose, 'Walk: Done']);
    expect(await values(`${feed}?what=doses`, 'entries')).toEqual([dose]);
    expect(await values(`${feed}?what=other`, 'entries')).toEqual(['Walk: Done']);
  });

  it('FR-1011: the export carries the limits', async () => {
    const { owner, item } = await family({ gapHours: 6, maxPerDay: null });
    const { items } = (await owner.req('GET', '/api/export')).body as {
      items: { id: string; versions: { asNeeded: unknown }[] }[];
    };
    expect(items.find((i) => i.id === item.id)!.versions[0]!.asNeeded).toEqual({
      gapHours: 6,
      maxPerDay: null,
    });
  });
});

describe('IMP-351 putting a removed as-needed dose back', () => {
  it('FR-1306 FR-312: Undo is checked like a new dose; confirmed puts it back', async () => {
    const { owner, ayesha, item, advance } = await family();
    advance(3 * H); // 10:00
    const first = (await give(owner, item.id)).body as { id: string };
    advance(MIN);
    expect((await owner.req('DELETE', `/api/measurements/${first.id}`)).status).toBe(200);
    advance(30 * MIN); // 10:31
    expect((await give(ayesha, item.id)).status).toBe(201);
    advance(MIN);
    // Two doses 31 minutes apart, with a 4 hour gap: asked first, nothing put back.
    const asked = await owner.req('POST', `/api/measurements/${first.id}/restore`);
    expect(asked.status).toBe(409);
    expect(asked.body.error.code).toBe('as_needed_check');
    expect(asked.body.error.message).toContain('Paracetamol');
    expect((await prn(owner)).entries).toHaveLength(1);
    const anyway = await owner.req('POST', `/api/measurements/${first.id}/restore`, {
      confirmed: true,
    });
    expect(anyway.status).toBe(201);
    expect((await prn(owner)).entries).toHaveLength(2);
  });

  it('FR-312: with nothing given since, Undo puts it back without asking', async () => {
    const { owner, item, advance } = await family();
    advance(3 * H);
    const first = (await give(owner, item.id)).body as { id: string };
    advance(MIN);
    await owner.req('DELETE', `/api/measurements/${first.id}`);
    advance(MIN);
    expect((await owner.req('POST', `/api/measurements/${first.id}/restore`)).status).toBe(201);
    expect((await prn(owner)).entries).toHaveLength(1);
  });
});
