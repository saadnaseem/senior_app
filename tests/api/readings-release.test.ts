// Readings release (2026-12-24): 004 FR-352 (urine quick amounts), FR-351 (the Note item).
import { describe, expect, it } from 'vitest';
import { MIN, Phone, freezeClock, joinAs, setupCircle } from './helpers';

const DEFAULTS = [100, 200, 300, 400];
const OWN = [150, 250, 350, 500];
const set = (p: Phone, amounts: unknown) => p.req('POST', '/api/circle/urine-amounts', { amounts });
const activity = async (p: Phone, q = '') =>
  (await p.req('GET', `/api/history/activity${q}`)).body.entries as {
    kind: string;
    text?: string;
    by: string;
    at: string;
    key: string;
  }[];

describe('CK-352 urine quick amounts (IMP-302)', () => {
  it('FR-352: 100, 200, 300, 400 until an admin sets the family’s own', async () => {
    const { owner } = await setupCircle();
    expect((await owner.req('GET', '/api/me')).body.circle.urineAmounts).toEqual(DEFAULTS);
    expect((await owner.req('GET', '/api/today')).body.urineAmounts).toEqual(DEFAULTS);
  });

  it('FR-352: an admin sets four amounts; every member gets them on Today, a History day and /api/me', async () => {
    const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z'));
    const { owner, token } = await setupCircle();
    const sara = new Phone('203.0.113.60');
    await joinAs(sara, token, { newName: 'Sara' });
    advance(MIN);
    const r = await set(owner, OWN);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ amounts: OWN });
    for (const p of [owner, sara]) {
      expect((await p.req('GET', '/api/me')).body.circle.urineAmounts).toEqual(OWN);
      const today = (await p.req('GET', '/api/today')).body;
      expect(today.urineAmounts).toEqual(OWN); // in the set order
      expect((await p.req('GET', `/api/history/${today.date}`)).body.urineAmounts).toEqual(OWN);
    }
    // NFR-301: one of them is saved as any amount is.
    const saved = await sara.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 350 });
    expect(saved.status).toBe(201);
  });

  it('FR-352: a member who is not an admin is refused by the server; nothing changes', async () => {
    const { owner, token } = await setupCircle();
    const sara = new Phone('203.0.113.61');
    await joinAs(sara, token, { newName: 'Sara' });
    const r = await set(sara, OWN);
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('not_admin');
    expect((await owner.req('GET', '/api/today')).body.urineAmounts).toEqual(DEFAULTS);
    expect((await activity(owner)).filter((e) => e.kind === 'setting')).toEqual([]);
    // Signed out: refused too.
    expect((await set(new Phone('203.0.113.62'), OWN)).body.error.code).toBe('not_signed_in');
  });

  it('FR-352: anything but four whole amounts, 1 to 2,000, rising, is refused', async () => {
    const { owner } = await setupCircle();
    for (const bad of [
      [0, 200, 300, 400],
      [100, 200, 300, 2001],
      [100, 150.5, 300, 400],
      [100, 100, 300, 400],
      [400, 300, 200, 100],
      [100, 200, 300],
      [100, 200, 300, 400, 500],
      ['100', '200', '300', '400'],
      [100, null, 300, 400],
      '100,200,300,400',
      undefined,
    ]) {
      const r = await set(owner, bad);
      expect(r.status, JSON.stringify(bad)).toBe(400);
      expect(r.body.error.code).toBe('invalid_input');
    }
    expect((await owner.req('GET', '/api/today')).body.urineAmounts).toEqual(DEFAULTS);
    expect((await set(owner, [1, 2, 1999, 2000])).status).toBe(200);
  });

  it('FR-352, 008 FR-741: each change is one line in All activity, with who and when; the same amounts again write nothing', async () => {
    const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z'));
    const { owner, token, ownerId } = await setupCircle();
    const sara = new Phone('203.0.113.63');
    await joinAs(sara, token, { newName: 'Sara' });
    advance(MIN);
    await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 300 });
    advance(MIN);
    await set(owner, OWN);
    await set(owner, OWN); // unchanged
    advance(MIN);
    await set(owner, DEFAULTS); // back to the defaults, by choice
    await set(owner, DEFAULTS);

    const all = await activity(sara); // any member reads it
    const lines = all.filter((e) => e.kind === 'setting');
    expect(lines.map((e) => e.text)).toEqual([
      'Urine amounts changed from 150, 250, 350, 500 mL to 100, 200, 300, 400 mL',
      'Urine amounts changed from 100, 200, 300, 400 mL to 150, 250, 350, 500 mL',
    ]);
    expect(lines.map((e) => e.by)).toEqual(['Omar', 'Omar']);
    expect(lines.map((e) => e.at)).toEqual([
      '2026-12-06T02:03:00.000Z',
      '2026-12-06T02:02:00.000Z',
    ]);
    // In time order with everything else: both are newer than the urine entry.
    expect(all.map((e) => e.kind)).toEqual(['setting', 'setting', 'urine']);

    // FR-741: not a reading or an item; Done by and Search apply; paging shows each once.
    expect((await activity(owner, '?what=urine')).map((e) => e.kind)).toEqual(['urine']);
    const saraId = (await sara.req('GET', '/api/me')).body.member.id;
    expect(await activity(owner, `?who=${saraId}`)).toEqual([]);
    expect((await activity(owner, `?who=${ownerId}`)).length).toBe(3);
    expect((await activity(owner, '?q=urine%20amounts')).map((e) => e.kind)).toEqual([
      'setting',
      'setting',
    ]);
    const next = await activity(
      owner,
      `?before=${encodeURIComponent(`${lines[0]!.at}~${lines[0]!.key}`)}`,
    );
    expect(next.map((e) => e.kind)).toEqual(['setting', 'urine']);
  });
});

describe('CK-351 the Note item (IMP-304)', () => {
  async function chart() {
    freezeClock(Date.parse('2026-12-06T02:00:00Z'));
    const c = await setupCircle();
    const add = async (name: string, unit?: string) =>
      (await c.owner.req('POST', '/api/schedule', { kind: 'custom', name, unit, times: [] })).body
        .id as string;
    const save = (itemId: string, note: string, value: number | null = null) =>
      c.owner.req('POST', '/api/measurements', { kind: 'custom', itemId, value, note });
    return { ...c, add, save };
  }

  it('FR-351: a note of 200 characters is saved on the Note item and shown on Today; 201 is refused', async () => {
    const { owner, add, save } = await chart();
    const note = await add('Note');
    const text = `Ate little at lunch. ${'x'.repeat(179)}`;
    expect([...text].length).toBe(200);
    const ok = await save(note, text);
    expect(ok.status).toBe(201);
    const today = (await owner.req('GET', '/api/today')).body;
    const log = today.logs.find((l: { itemId: string }) => l.itemId === note);
    expect(log.unit).toBeNull();
    expect(log.entries.map((e: { note: string }) => e.note)).toEqual([text]);

    const long = await save(note, 'x'.repeat(201));
    expect(long.status).toBe(400);
    expect(long.body.error).toMatchObject({ code: 'invalid_input', fields: ['note'] });
  });

  it('FR-351: every other item keeps 80 characters, with or without a unit', async () => {
    const { owner, add, save } = await chart();
    const walk = await add('Walk');
    const weight = await add('Weight', 'kg');
    const noteKg = await add('Note', 'kg'); // named Note, but it records a number
    expect((await save(walk, 'x'.repeat(80))).status).toBe(201);
    for (const r of [
      await save(walk, 'x'.repeat(81)),
      await save(weight, 'x'.repeat(81), 70),
      await save(noteKg, 'x'.repeat(81), 70),
    ]) {
      expect(r.status).toBe(400);
      expect(r.body.error).toMatchObject({
        code: 'invalid_input',
        fields: ['note'],
        message: 'Note: up to 80 characters.',
      });
    }
    // BP and urine notes are 80 too (FR-320).
    const urine = await owner.req('POST', '/api/measurements', {
      kind: 'urine',
      volumeMl: 300,
      note: 'x'.repeat(81),
    });
    expect(urine.status).toBe(400);
  });

  it('FR-351, FR-313: an edit holds the same limits', async () => {
    const { owner, add, save } = await chart();
    const note = await add('Note');
    const walk = await add('Walk');
    const a = (await save(note, 'short')).body;
    const b = (await save(walk, 'short')).body;
    const edit = (id: string, itemId: string, text: string) =>
      owner.req('PUT', `/api/measurements/${id}`, {
        kind: 'custom',
        itemId,
        value: null,
        note: text,
      });
    expect((await edit(b.id, walk, 'x'.repeat(81))).status).toBe(400);
    expect((await edit(a.id, note, 'x'.repeat(201))).status).toBe(400);
    const ok = await edit(a.id, note, 'y'.repeat(200));
    expect(ok.status).toBeLessThan(300);
    expect(ok.body.note).toBe('y'.repeat(200));
  });
});
