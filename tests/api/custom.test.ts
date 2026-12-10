import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import type { ExportBody } from '../../src/shared/export';
import type { ReportBody } from '../../src/shared/report';
import type { TrendsBody } from '../../src/shared/trends';
import { DAY, MIN, Phone, freezeClock, joinAs, setupCircle } from './helpers';

// Dad is in Asia/Karachi (UTC+5). The chart starts 6 Dec at 07:00 there (02:00Z).
const START = Date.parse('2026-12-06T02:00:00Z');

async function chart() {
  const advance = freezeClock(START);
  const c = await setupCircle();
  const add = async (body: object) => c.owner.req('POST', '/api/schedule', body);
  return { ...c, advance, add };
}

describe('CK-121 Other items on the schedule', () => {
  it('FR-1101: Other may have no times and a unit; the other types still need a time', async () => {
    const { add } = await chart();
    const sugar = await add({ kind: 'custom', name: 'Blood sugar', unit: 'mg/dL', times: [] });
    expect(sugar.status).toBe(201);
    expect(sugar.body).toMatchObject({ kind: 'custom', unit: 'mg/dL', times: [], doseText: null });
    const walk = await add({ kind: 'custom', name: 'Walk', times: ['17:00'] });
    expect(walk.body).toMatchObject({ kind: 'custom', unit: null, times: ['17:00'] });
    const pills = await add({ kind: 'medicine', name: 'Pills', times: [] });
    expect(pills.status).toBe(400);
    expect(pills.body.error).toMatchObject({ code: 'invalid_input' });
    const long = await add({ kind: 'custom', name: 'X', unit: 'u'.repeat(21), times: [] });
    expect(long.status).toBe(400);
  });

  it('FR-1101: a unit is only kept for Other items', async () => {
    const { add } = await chart();
    const r = await add({ kind: 'medicine', name: 'Pills', unit: 'mg', times: ['09:00'] });
    expect(r.body.unit).toBeNull();
  });

  it('NFR-1101: existing types read back unchanged next to Other items', async () => {
    const { add, owner } = await chart();
    await add({ kind: 'insulin', name: 'Insulin', times: ['08:00'] });
    await add({ kind: 'bp', name: 'BP check', times: ['09:00'] });
    await add({ kind: 'custom', name: 'Weight', unit: 'kg', times: [] });
    const s = await owner.req('GET', '/api/schedule');
    expect(s.body.items.map((i: { kind: string }) => i.kind)).toEqual(['insulin', 'bp', 'custom']);
    const raw = await env.DB.prepare('SELECT kind, is_custom FROM care_item ORDER BY rowid').all();
    expect(raw.results).toEqual([
      { kind: 'insulin', is_custom: 0 },
      { kind: 'bp', is_custom: 0 },
      { kind: 'medicine', is_custom: 1 },
    ]);
  });
});

describe('CK-122 Today: timed and anytime Other items', () => {
  it('FR-1102/FR-1103: timed ones are doses; untimed ones are under Log anytime, never doses', async () => {
    const { add, owner } = await chart();
    await add({ kind: 'custom', name: 'Blood sugar', unit: 'mg/dL', times: ['12:00'] });
    await add({ kind: 'custom', name: 'Water', unit: 'glasses', times: [] });
    const t = (await owner.req('GET', '/api/today')).body;
    expect(
      t.doses.map((d: { name: string; kind: string; unit: string }) => [d.name, d.kind, d.unit]),
    ).toEqual([['Blood sugar', 'custom', 'mg/dL']]);
    // 003 FR-254: a timed item with a unit is in "Log a reading" too, for extra readings.
    expect(t.logs).toEqual([
      expect.objectContaining({ name: 'Blood sugar', unit: 'mg/dL', entries: [] }),
      expect.objectContaining({ name: 'Water', unit: 'glasses', entries: [] }),
    ]);
  });

  it('FR-1104: a dose with a unit needs a number; the entry completes the dose', async () => {
    const { add, owner, advance } = await chart();
    const item = (
      await add({ kind: 'custom', name: 'Blood sugar', unit: 'mg/dL', times: ['08:00'] })
    ).body;
    advance(65 * MIN); // 08:05
    const dose = (await owner.req('GET', '/api/today')).body.doses[0];
    const tap = await owner.req('POST', '/api/doses', {
      itemId: item.id,
      at: dose.at,
      status: 'given',
    });
    expect(tap.status).toBe(400);
    expect(tap.body.error.fields).toEqual(['value']);

    const none = await owner.req('POST', '/api/measurements', {
      kind: 'custom',
      itemId: item.id,
      value: null,
      dose: { itemId: item.id, at: dose.at },
    });
    expect(none.status).toBe(400);
    const big = await owner.req('POST', '/api/measurements', {
      kind: 'custom',
      itemId: item.id,
      value: 2_000_000,
    });
    expect(big.status).toBe(400);

    const e = await owner.req('POST', '/api/measurements', {
      kind: 'custom',
      itemId: item.id,
      value: 5.6,
      note: 'after tea',
      dose: { itemId: item.id, at: dose.at },
    });
    expect(e.status).toBe(201);
    expect(e.body).toMatchObject({ value: 5.6, unit: 'mg/dL', note: 'after tea', by: 'Omar' });
    const t = (await owner.req('GET', '/api/today')).body;
    expect(t.doses[0].record).toMatchObject({ status: 'given', reading: '5.6 mg/dL' });
    // Shown on the dose row, not twice; the item stays in "Log a reading" (003 FR-254).
    expect(t.logs).toHaveLength(1);
    expect(t.logs[0].entries).toEqual([]);

    // Skipping still works for a unit item.
    advance(DAY);
    const next = (await owner.req('GET', '/api/today')).body.doses[0];
    const skip = await owner.req('POST', '/api/doses', {
      itemId: item.id,
      at: next.at,
      status: 'skipped',
    });
    expect(skip.status).toBe(201);
  });

  it('FR-1104: with no unit, a dose is one tap and an anytime entry is just Done', async () => {
    const { add, owner, advance } = await chart();
    const walk = (await add({ kind: 'custom', name: 'Walk', times: ['08:00'] })).body;
    const drops = (await add({ kind: 'custom', name: 'Eye drops', times: [] })).body;
    advance(65 * MIN);
    const dose = (await owner.req('GET', '/api/today')).body.doses[0];
    const tap = await owner.req('POST', '/api/doses', {
      itemId: walk.id,
      at: dose.at,
      status: 'given',
    });
    expect(tap.status).toBe(201);
    const withNumber = await owner.req('POST', '/api/measurements', {
      kind: 'custom',
      itemId: drops.id,
      value: 3,
    });
    expect(withNumber.status).toBe(400);
    const done = await owner.req('POST', '/api/measurements', {
      kind: 'custom',
      itemId: drops.id,
      value: null,
      note: 'left eye',
    });
    expect(done.status).toBe(201);
    const t = (await owner.req('GET', '/api/today')).body;
    expect(t.logs[0].entries).toEqual([
      expect.objectContaining({ value: null, unit: null, note: 'left eye', by: 'Omar' }),
    ]);
  });

  it('FR-1105: an entry keeps the picked moment and counts on that day, shown with who', async () => {
    const { add, owner, advance } = await chart();
    const w = (await add({ kind: 'custom', name: 'Weight', unit: 'kg', times: [] })).body;
    advance(DAY); // 7 Dec 07:00
    const picked = '2026-12-06T18:50:00.000Z'; // 23:50 on 6 Dec in Karachi
    const r = await owner.req('POST', '/api/measurements', {
      kind: 'custom',
      itemId: w.id,
      value: 71.4,
      takenAt: picked,
    });
    expect(r.body.takenAt).toBe(picked);
    const day = (await owner.req('GET', '/api/history/2026-12-06')).body;
    expect(day.logs[0].entries).toEqual([
      expect.objectContaining({ value: 71.4, takenAt: picked }),
    ]);
    expect(day.log).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'custom', action: 'added', late: true, by: 'Omar' }),
      ]),
    );
    expect((await owner.req('GET', '/api/today')).body.logs[0].entries).toEqual([]);
  });

  it('FR-1105: an entry a minute before the item was added still saves (the picker rounds down)', async () => {
    const { add, owner, advance } = await chart();
    advance(30_000);
    const w = (await add({ kind: 'custom', name: 'Weight', unit: 'kg', times: [] })).body;
    const r = await owner.req('POST', '/api/measurements', {
      kind: 'custom',
      itemId: w.id,
      value: 70,
      takenAt: new Date(START).toISOString(),
    });
    expect(r.status).toBe(201);
    expect(r.body.unit).toBe('kg');
  });

  it('FR-1106: a stopped item takes no new entries', async () => {
    const { add, owner, advance } = await chart();
    const w = (await add({ kind: 'custom', name: 'Weight', unit: 'kg', times: [] })).body;
    advance(MIN);
    await owner.req('DELETE', `/api/schedule/${w.id}`, { version: w.version });
    const r = await owner.req('POST', '/api/measurements', {
      kind: 'custom',
      itemId: w.id,
      value: 70,
    });
    expect(r.status).toBe(404);
  });
});

describe('CK-123 removing, undoing and unit changes', () => {
  it('FR-1106: removing the entry that completed a dose opens the dose again; undo removes the entry', async () => {
    const { add, owner, advance, token } = await chart();
    const ayesha = new Phone('203.0.113.2');
    await joinAs(ayesha, token, { newName: 'Ayesha' });
    const item = (await add({ kind: 'custom', name: 'Sugar', unit: 'mg/dL', times: ['08:00'] }))
      .body;
    advance(65 * MIN);
    const dose = (await owner.req('GET', '/api/today')).body.doses[0];
    const post = () =>
      owner.req('POST', '/api/measurements', {
        kind: 'custom',
        itemId: item.id,
        value: 120,
        dose: { itemId: item.id, at: dose.at },
      });
    const e = await post();
    expect((await ayesha.req('DELETE', `/api/measurements/${e.body.id}`)).status).toBe(200);
    let t = (await owner.req('GET', '/api/today')).body;
    expect(t.doses[0].record).toBeNull();
    const row = await env.DB.prepare('SELECT removed_at, removed_by FROM custom_entry WHERE id = ?')
      .bind(e.body.id)
      .first<{ removed_at: string; removed_by: string }>();
    expect(row!.removed_at).not.toBeNull();

    const again = await post();
    expect(again.status).toBe(201);
    t = (await owner.req('GET', '/api/today')).body;
    await owner.req('POST', `/api/doses/${t.doses[0].record.id}/undo`);
    const gone = await env.DB.prepare('SELECT removed_at FROM custom_entry WHERE id = ?')
      .bind(again.body.id)
      .first<{ removed_at: string | null }>();
    expect(gone!.removed_at).not.toBeNull();
    expect((await owner.req('GET', '/api/today')).body.doses[0].record).toBeNull();
  });

  it('FR-1107: old entries keep their unit after the unit changes; the change is logged', async () => {
    const { add, owner, advance } = await chart();
    const item = (await add({ kind: 'custom', name: 'Sugar', unit: 'mg/dL', times: [] })).body;
    await owner.req('POST', '/api/measurements', { kind: 'custom', itemId: item.id, value: 110 });
    advance(MIN);
    const edit = await owner.req('PUT', `/api/schedule/${item.id}`, {
      version: item.version,
      name: 'Sugar',
      unit: 'mmol/L',
      times: [],
    });
    expect(edit.status).toBe(200);
    advance(MIN);
    await owner.req('POST', '/api/measurements', { kind: 'custom', itemId: item.id, value: 6.1 });
    const t = (await owner.req('GET', '/api/today')).body;
    expect(t.logs[0].unit).toBe('mmol/L');
    expect(
      t.logs[0].entries.map((e: { value: number; unit: string }) => [e.value, e.unit]),
    ).toEqual([
      [110, 'mg/dL'],
      [6.1, 'mmol/L'],
    ]);
    const changes = (await owner.req('GET', '/api/schedule/changes')).body;
    expect(changes[0].fields).toEqual([{ field: 'unit', before: 'mg/dL', after: 'mmol/L' }]);
  });
});

describe('CK-124 trends, report and export', () => {
  async function withEntries() {
    const c = await chart();
    const item = (await c.add({ kind: 'custom', name: 'Sugar', unit: 'mg/dL', times: [] })).body;
    const drops = (await c.add({ kind: 'custom', name: 'Drops', times: [] })).body;
    for (const v of [100, 140, 120]) {
      await c.owner.req('POST', '/api/measurements', { kind: 'custom', itemId: item.id, value: v });
      c.advance(30 * MIN);
    }
    await c.owner.req('POST', '/api/measurements', {
      kind: 'custom',
      itemId: drops.id,
      value: null,
    });
    return { ...c, item, drops };
  }

  it('FR-1108: trends has one series per Other item with its entries', async () => {
    const { owner } = await withEntries();
    const t = (await owner.req('GET', '/api/trends?days=7')).body as TrendsBody;
    expect(t.custom.map((s) => [s.name, s.unit, s.points.map((p) => p.value)])).toEqual([
      ['Drops', null, [null]],
      ['Sugar', 'mg/dL', [100, 140, 120]],
    ]);
  });

  it('FR-1109: the report lists the entries of each Other item in the range', async () => {
    const { owner } = await withEntries();
    const r = (await owner.req('GET', '/api/report?from=2026-12-06&to=2026-12-06'))
      .body as ReportBody;
    expect(r.custom.find((s) => s.name === 'Sugar')!.points).toHaveLength(3);
  });

  it('FR-1110: the export has every entry, removed ones marked', async () => {
    const { owner, item } = await withEntries();
    const extra = await owner.req('POST', '/api/measurements', {
      kind: 'custom',
      itemId: item.id,
      value: 1,
    });
    await owner.req('DELETE', `/api/measurements/${extra.body.id}`);
    const body = (await owner.req('GET', '/api/export')).body as ExportBody;
    expect(body.items.map((i) => [i.kind, i.versions[0]!.unit])).toEqual([
      ['custom', 'mg/dL'],
      ['custom', null],
    ]);
    expect(body.entries.map((e) => [e.value, e.unit, e.removedBy])).toEqual([
      [100, 'mg/dL', null],
      [140, 'mg/dL', null],
      [120, 'mg/dL', null],
      [null, null, null],
      [1, 'mg/dL', 'Omar'],
    ]);
  });
});

describe('003 FR-254 (audit 2026-12-10) a timed Other item with a unit takes extra readings', () => {
  it('FR-254: Blood sugar at 08:00 is in "Log a reading"; a 15:00 reading is its own entry', async () => {
    const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z')); // 07:00 in Karachi
    const { owner } = await setupCircle();
    const item = (
      await owner.req('POST', '/api/schedule', {
        kind: 'custom',
        name: 'Blood sugar',
        unit: 'mg/dL',
        range: [20, 600],
        times: ['08:00'],
      })
    ).body;
    await owner.req('POST', '/api/schedule', { kind: 'custom', name: 'Walk', times: ['09:00'] });
    const before = (await owner.req('GET', '/api/today')).body;
    // The unit item is offered; a timed item without a unit (Walk) is marked from its row.
    expect(before.logs.map((l: { name: string }) => l.name)).toEqual(['Blood sugar']);
    advance(8 * 60 * 60_000); // 15:00
    const e = await owner.req('POST', '/api/measurements', {
      kind: 'custom',
      itemId: item.id,
      value: 123,
    });
    expect(e.status).toBe(201);
    const t = (await owner.req('GET', '/api/today')).body;
    expect(t.logs[0].entries).toMatchObject([{ value: 123, unit: 'mg/dL' }]);
    expect(t.doses.find((d: { name: string }) => d.name === 'Blood sugar').record).toBeNull();
  });
});
