// 014 (IMP-362): the tools that write, log_reading and undo_entry, called the way an assistant
// calls them: over /mcp with a token from the OAuth flow.
import { env } from 'cloudflare:test';
import { describe, expect, it, vi } from 'vitest';
import { DAY, MIN, freezeClock } from './helpers';
import {
  agentsApi,
  connectAs,
  family,
  register,
  rpc,
  turn,
  type Assistant,
  type Json,
} from './agent-helpers';

const tool = async (a: Assistant, name: string, args: Record<string, unknown>) =>
  (await rpc(a.access, 'tools/call', { name, arguments: args })).body.result as Json;
const log = (a: Assistant, args: Record<string, unknown>) => tool(a, 'log_reading', args);
const undo = (a: Assistant, args: Record<string, unknown>) => tool(a, 'undo_entry', args);
const text = (r: Json) => r.content[0].text as string;
/** A refusal: a tool error with the app's code and words (FR-1430). */
const refused = (r: Json) => [r.isError, r.structuredContent.error.code, text(r)];

const count = async (sql: string, ...binds: unknown[]) =>
  (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${sql}`)
    .bind(...binds)
    .first<number>('n'))!;
const rows = (table: string) => env.DB.prepare(`SELECT * FROM ${table}`).all<Json>();

/**
 * A family whose chart began two days ago, assistants on, Omar's assistant connected.
 * Now is 5:00 PM on 2026-12-06 in Karachi (12:00 UTC).
 */
async function world() {
  const advance = freezeClock(Date.parse('2026-12-04T12:00:00Z'));
  const f = await family();
  advance(2 * DAY);
  const a = await connectAs(f.owner);
  const add = async (item: Record<string, unknown>) => {
    const r = await f.owner.req('POST', '/api/schedule', item);
    expect(r.status).toBe(201);
    return r.body as Json;
  };
  return { ...f, a, advance, add };
}

/** An open Today screen: the live messages it has heard. */
async function listen() {
  const circleId = (await env.DB.prepare('SELECT id FROM circle').first<{ id: string }>())!.id;
  const res = await env.HUB.get(env.HUB.idFromName(circleId)).fetch('https://hub/live', {
    headers: { Upgrade: 'websocket' },
  });
  const ws = res.webSocket!;
  ws.accept();
  const heard: string[] = [];
  ws.addEventListener('message', (e) => {
    heard.push(String(e.data));
  });
  const settle = () => new Promise((r) => setTimeout(r, 50));
  return { heard, settle, close: () => ws.close() };
}

describe('CK-1410 the tools', () => {
  it('FR-1410: exactly get_day, log_reading and undo_entry; mark_doses is parked and not offered', async () => {
    const { a } = await world();
    const { tools } = (await rpc(a.access, 'tools/list')).body.result;
    expect(tools.map((t: Json) => t.name)).toEqual(['get_day', 'log_reading', 'undo_entry']);
    expect(JSON.stringify(tools)).not.toContain('mark_doses');
  });

  it('FR-1410: each write tool states its rules in plain words, in the description and the schema', async () => {
    const { a } = await world();
    const { tools } = (await rpc(a.access, 'tools/list')).body.result;
    const [, logTool, undoTool] = tools as Json[];
    for (const words of [
      "Dad's time zone (Asia/Karachi), not the user's own",
      'A time later than now is refused',
      'more than 30 days back is refused',
      'a whole number from 1 to 2000',
      'systolic (50 to 260) and diastolic (30 to 160)',
      'If it fits none or several, nothing is saved and the answer lists the names',
      'Medicines, insulin and other scheduled doses cannot be marked here',
      'dry_run: true checks everything',
      'with the same request_id: within 24 hours it returns the first answer',
      'up to 80 characters',
    ])
      expect(logTool.description).toContain(words);
    for (const words of [
      'this assistant connection saved',
      'The reading is not deleted',
      'Refused: a reading made on a phone, by another person or by another assistant',
      'dry_run: true checks everything',
      'request_id',
    ])
      expect(undoTool.description).toContain(words);
    for (const t of [logTool, undoTool])
      for (const p of Object.values(t.inputSchema.properties) as Json[])
        expect(p.description).toBeTruthy();
    expect(logTool.inputSchema.required).toEqual(['kind']);
    expect(logTool.inputSchema.properties.kind.enum).toEqual(['urine', 'bp', 'other']);
    expect(undoTool.inputSchema.required).toEqual(['entry']);
  });
});

describe('CK-1412 log_reading', () => {
  it('FR-1412: urine, with the plain line, the facts and the day total', async () => {
    const { a } = await world();
    const first = await log(a, { kind: 'urine', ml: 200 });
    expect(first.isError).toBeUndefined();
    expect(text(first)).toBe("Saved: urine 200 mL at 5:00 PM (Dad's time). Today's total 200 mL.");
    expect(first.structuredContent).toEqual({
      saved: true,
      removed: false,
      dryRun: false,
      entry: expect.stringMatching(/^[0-9a-f-]{36}$/),
      kind: 'urine',
      name: 'Urine',
      value: '200 mL',
      date: '2026-12-06',
      time: '17:00',
      timeZone: 'Asia/Karachi',
      addedLater: false,
      by: 'Omar via Claude',
      urineTotalMl: 200,
    });
    const second = await log(a, { kind: 'urine', ml: 450, note: '  dark  ' });
    expect(text(second)).toContain("Today's total 650 mL.");
    expect(second.structuredContent.note).toBe('dark');
    const day = (await tool(a, 'get_day', {})).structuredContent;
    expect(day.urineTotalMl).toBe(650);
    expect(day.urine.map((u: Json) => u.by)).toEqual(['Omar via Claude', 'Omar via Claude']);
  });

  it('FR-1412: BP with and without a pulse', async () => {
    const { a } = await world();
    const r = await log(a, { kind: 'bp', systolic: 130, diastolic: 85, pulse: 72 });
    expect(text(r)).toBe("Saved: BP 130/85 pulse 72 at 5:00 PM (Dad's time).");
    expect(r.structuredContent).toMatchObject({ kind: 'bp', name: 'BP', value: '130/85 pulse 72' });
    const bare = await log(a, { kind: 'bp', systolic: 128, diastolic: 80 });
    expect(bare.structuredContent.value).toBe('128/80');
    const { results } = await rows('measurement');
    expect(results.map((m) => [m.systolic, m.diastolic, m.pulse])).toEqual([
      [130, 85, 72],
      [128, 80, null],
    ]);
  });

  it('FR-1412: an Other item with a number, and one with none', async () => {
    const { a, add } = await world();
    await add({ kind: 'custom', name: 'Blood sugar', unit: 'mg/dL', times: [], range: [20, 600] });
    await add({ kind: 'custom', name: 'Physio', times: [] });
    const sugar = await log(a, { kind: 'other', item: 'Blood sugar', value: 110 });
    expect(text(sugar)).toBe("Saved: Blood sugar 110 mg/dL at 5:00 PM (Dad's time).");
    expect(sugar.structuredContent).toMatchObject({ kind: 'other', name: 'Blood sugar' });
    const physio = await log(a, { kind: 'other', item: 'Physio' });
    expect(text(physio)).toBe("Saved: Physio done at 5:00 PM (Dad's time).");
    const { results } = await rows('custom_entry');
    expect(results.map((e) => [e.value, e.unit])).toEqual([
      [110, 'mg/dL'],
      [null, null],
    ]);
  });

  it("FR-1412: the app's value rules, in the app's words; nothing is saved", async () => {
    const { a, owner, add } = await world();
    const sugar = await add({
      kind: 'custom',
      name: 'Blood sugar',
      unit: 'mg/dL',
      times: [],
      range: [20, 600],
    });
    const physio = await add({ kind: 'custom', name: 'Physio', times: [] });
    const app = async (body: Record<string, unknown>) =>
      (await owner.req('POST', '/api/measurements', body)).body.error.message as string;
    // [what the assistant sends, the same thing sent by the app]
    const cases: [Record<string, unknown>, Record<string, unknown>][] = [
      [
        { kind: 'urine', ml: 0 },
        { kind: 'urine', volumeMl: 0 },
      ],
      [
        { kind: 'urine', ml: 2001 },
        { kind: 'urine', volumeMl: 2001 },
      ],
      [
        { kind: 'bp', systolic: 300, diastolic: 85 },
        { kind: 'bp', systolic: 300, diastolic: 85 },
      ],
      [
        { kind: 'bp', systolic: 120, diastolic: 130 },
        { kind: 'bp', systolic: 120, diastolic: 130 },
      ],
      [
        { kind: 'bp', systolic: 120, diastolic: 80, pulse: 10 },
        { kind: 'bp', systolic: 120, diastolic: 80, pulse: 10 },
      ],
      [
        { kind: 'other', item: 'Blood sugar' },
        { kind: 'custom', itemId: sugar.id, value: null },
      ],
      [
        { kind: 'other', item: 'Blood sugar', value: 700 },
        { kind: 'custom', itemId: sugar.id, value: 700 },
      ],
      [
        { kind: 'other', item: 'Physio', value: 3 },
        { kind: 'custom', itemId: physio.id, value: 3 },
      ],
    ];
    for (const [said, typed] of cases) {
      const r = await log(a, said);
      const words = await app(typed);
      expect(words).not.toBe('Something in the form needs fixing.');
      expect(refused(r)).toEqual([true, 'invalid_input', words]);
    }
    // The app's form says these before it sends anything (004 FR-350).
    expect(refused(await log(a, { kind: 'urine', ml: 150.5 }))).toEqual([
      true,
      'invalid_input',
      'Amount in mL: whole numbers, 1 to 2,000.',
    ]);
    expect(text(await log(a, { kind: 'urine' }))).toBe('Amount in mL: whole numbers, 1 to 2,000.');
    expect(text(await log(a, { kind: 'bp', systolic: 120 }))).toBe('Bottom number: 30 to 160.');
    expect(text(await log(a, { kind: 'bp', systolic: 120.5, diastolic: 80 }))).toBe(
      'Top number: whole numbers, 50 to 260.',
    );
    expect(text(await log(a, { kind: 'urine', ml: 200, note: 'x'.repeat(81) }))).toBe(
      'Keep the note to 80 characters.',
    );
    expect(await count('measurement')).toBe(0);
    expect(await count('custom_entry')).toBe(0);
  });

  it("FR-1412: another kind's fields are refused, not dropped", async () => {
    const { a } = await world();
    expect(refused(await log(a, { kind: 'urine', ml: 200, systolic: 130 }))).toEqual([
      true,
      'invalid_input',
      'Kind "urine" takes ml; not systolic.',
    ]);
    expect(text(await log(a, { kind: 'bp', systolic: 130, diastolic: 85, ml: 200 }))).toBe(
      'Kind "bp" takes systolic, diastolic, pulse; not ml.',
    );
    expect(text(await log(a, { kind: 'other', item: 'x', pulse: 70 }))).toBe(
      'Kind "other" takes item, value; not pulse.',
    );
    expect(await count('measurement')).toBe(0);
  });

  it('FR-1412: a medicine, an as-needed one and a timed item are marked in the app, not logged here', async () => {
    const { a, add } = await world();
    await add({ kind: 'medicine', name: 'Metformin', doseText: '500 mg', times: ['08:00'] });
    await add({
      kind: 'medicine',
      name: 'Panadol',
      doseText: '500 mg',
      times: [],
      asNeeded: { gapHours: 4, maxPerDay: 3 },
    });
    await add({ kind: 'custom', name: 'Walk', times: ['17:00'] });
    for (const item of ['Metformin', 'panadol 500 mg', 'walk']) {
      const r = await log(a, { kind: 'other', item });
      expect(refused(r)).toEqual([
        true,
        'item_not_found',
        expect.stringMatching(
          /^(Metformin|Panadol|Walk) is marked as a dose in the app, not logged as a reading\. An assistant cannot mark doses yet\.$/,
        ),
      ]);
    }
    expect(await count('custom_entry')).toBe(0);
    expect(await count('dose_record')).toBe(0);
  });

  it('FR-1412: a reading does not tick a scheduled BP check', async () => {
    const { a, add, owner } = await world();
    await add({ kind: 'bp', name: 'BP check', times: ['16:00'] });
    await log(a, { kind: 'bp', systolic: 130, diastolic: 85 });
    expect(await count('dose_record')).toBe(0);
    const today = (await owner.req('GET', '/api/today')).body;
    expect(today.bp).toHaveLength(1);
  });

  it('FR-1412: a number far from usual is saved, and the answer says to check it', async () => {
    const { a } = await world();
    const r = await log(a, { kind: 'urine', ml: 1500 });
    expect(r.structuredContent).toMatchObject({ saved: true, checkNumber: true });
    expect(text(r)).toContain('That is far from usual readings: check the number.');
    const usual = await log(a, { kind: 'bp', systolic: 130, diastolic: 85 });
    expect(usual.structuredContent.checkNumber).toBeUndefined();
    const low = await log(a, { kind: 'bp', systolic: 75, diastolic: 40 });
    expect(low.structuredContent.checkNumber).toBe(true);
  });

  it("FR-1412, FR-1432: a BP at or above the family's limit says so, and the alert goes out once (004 FR-340)", async () => {
    const { a, owner } = await world();
    await owner.req('POST', '/api/alerts/bp-limit', { systolic: 180, diastolic: null });
    const under = await log(a, { kind: 'bp', systolic: 150, diastolic: 90 });
    expect(under.structuredContent.atOrOverLimit).toBeUndefined();
    expect(await count("alert_sent WHERE key = 'bp'")).toBe(0);
    const over = await log(a, { kind: 'bp', systolic: 190, diastolic: 95 });
    expect(over.structuredContent.atOrOverLimit).toBe('180/–');
    expect(text(over)).toContain("At or above the family's alert limit (180/–).");
    expect(await count("alert_sent WHERE key = 'bp'")).toBe(1);
    // 004 FR-345: an old reading is history, not an alert.
    await log(a, { kind: 'bp', systolic: 195, diastolic: 95, time: '08:00' });
    expect(await count("alert_sent WHERE key = 'bp'")).toBe(1);
  });

  it('FR-1401, FR-1405: the switch and Disconnect stop the write tools too', async () => {
    const { a, owner } = await world();
    await turn(owner, false);
    const off = await rpc(a.access, 'tools/call', {
      name: 'log_reading',
      arguments: { kind: 'urine', ml: 200 },
    });
    expect([off.status, off.body.error.code]).toEqual([403, 'agents_off']);
    await turn(owner, true);
    expect((await log(a, { kind: 'urine', ml: 200 })).structuredContent.saved).toBe(true);
    const [{ id }] = (await agentsApi(owner)).body.connections;
    expect((await agentsApi(owner, 'DELETE', `/${id}`)).status).toBe(200);
    const gone = await rpc(a.access, 'tools/call', {
      name: 'log_reading',
      arguments: { kind: 'urine', ml: 300 },
    });
    expect(gone.status).toBe(401);
    expect(await count('measurement')).toBe(1);
  });
});

describe('CK-1417 undo_entry', () => {
  it('FR-1417: undoes its own entry; the record is kept, marked removed, with who and when', async () => {
    const { a, ownerId } = await world();
    await log(a, { kind: 'urine', ml: 450 });
    const { entry } = (await log(a, { kind: 'urine', ml: 200 })).structuredContent;
    const r = await undo(a, { entry });
    expect(r.isError).toBeUndefined();
    expect(text(r)).toBe("Removed: urine 200 mL at 5:00 PM (Dad's time). Today's total 450 mL.");
    expect(r.structuredContent).toMatchObject({
      saved: false,
      removed: true,
      dryRun: false,
      entry,
      value: '200 mL',
      urineTotalMl: 450,
    });
    const row = await env.DB.prepare('SELECT * FROM measurement WHERE id = ?')
      .bind(entry)
      .first<Json>();
    expect(row).toMatchObject({
      volume_ml: 200,
      removed_by: ownerId,
      removed_at: '2026-12-06T12:00:00.000Z',
    });
    expect((await tool(a, 'get_day', {})).structuredContent.urineTotalMl).toBe(450);
    // Twice: the app's own words.
    expect(refused(await undo(a, { entry }))).toEqual([
      true,
      'measurement_gone',
      'That entry was already removed.',
    ]);
  });

  it('FR-1417: BP and Other entries too', async () => {
    const { a, add } = await world();
    await add({ kind: 'custom', name: 'Blood sugar', unit: 'mg/dL', times: [] });
    const bp = (await log(a, { kind: 'bp', systolic: 130, diastolic: 85 })).structuredContent;
    const sugar = (await log(a, { kind: 'other', item: 'sugar', value: 110 })).structuredContent;
    expect(text(await undo(a, { entry: bp.entry }))).toBe(
      "Removed: BP 130/85 at 5:00 PM (Dad's time).",
    );
    expect(text(await undo(a, { entry: sugar.entry }))).toBe(
      "Removed: Blood sugar 110 mg/dL at 5:00 PM (Dad's time).",
    );
    expect(await count('measurement WHERE removed_at IS NULL')).toBe(0);
    expect(await count('custom_entry WHERE removed_at IS NULL')).toBe(0);
    expect(await count('measurement')).toBe(1);
    expect(await count('custom_entry')).toBe(1);
  });

  it("FR-1417: a phone's entry, another member's, another connection's and an unknown one are refused", async () => {
    const { a, owner, ayesha } = await world();
    const ONLY = 'Only entries made through this assistant can be undone here.';
    const no = [true, 'not_allowed', ONLY];
    const phone = await ayesha.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 300 });
    expect(refused(await undo(a, { entry: phone.body.id }))).toEqual(no);
    const mine = await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 310 });
    expect(refused(await undo(a, { entry: mine.body.id }))).toEqual(no);
    // Ayesha's assistant, and Omar's second one.
    const hers = await connectAs(ayesha);
    const other = await connectAs(
      owner,
      ((await (await register('198.51.100.8', 'Other app')).json()) as Json).client_id,
    );
    const { entry } = (await log(hers, { kind: 'urine', ml: 320 })).structuredContent;
    expect(refused(await undo(a, { entry }))).toEqual(no);
    const own = (await log(a, { kind: 'urine', ml: 330 })).structuredContent.entry;
    expect(refused(await undo(other, { entry: own }))).toEqual(no);
    expect(refused(await undo(hers, { entry: own }))).toEqual(no);
    expect(refused(await undo(a, { entry: 'no-such-entry' }))).toEqual(no);
    expect(await count('measurement WHERE removed_at IS NOT NULL')).toBe(0);
    // Each can still undo its own.
    expect((await undo(hers, { entry })).structuredContent.removed).toBe(true);
    expect((await undo(a, { entry: own })).structuredContent.removed).toBe(true);
  });

  it("FR-1417: an entry edited in the app since is the phone's now", async () => {
    const { a, owner } = await world();
    const { entry } = (await log(a, { kind: 'urine', ml: 200 })).structuredContent;
    const edit = await owner.req('PUT', `/api/measurements/${entry}`, {
      kind: 'urine',
      volumeMl: 250,
    });
    expect(edit.status).toBe(200);
    expect(refused(await undo(a, { entry }))).toEqual([
      true,
      'measurement_gone',
      'That entry was already removed.',
    ]);
    expect(refused(await undo(a, { entry: edit.body.id }))[1]).toBe('not_allowed');
    expect((await owner.req('GET', '/api/today')).body.urineTotalMl).toBe(250);
  });

  it('FR-1417: outside the correction window it is refused (D-018)', async () => {
    const { a, advance } = await world();
    const { entry } = (await log(a, { kind: 'urine', ml: 200 })).structuredContent;
    advance(31 * DAY);
    expect(refused(await undo(a, { entry }))).toEqual([
      true,
      'too_old',
      'Days more than 30 days ago can no longer be changed.',
    ]);
    expect(await count('measurement WHERE removed_at IS NULL')).toBe(1);
  });
});

describe('CK-1420 names', () => {
  it('FR-1420: case, spaces and part of a name; several or none list the names; a stopped item never matches', async () => {
    const { a, add, owner } = await world();
    await add({ kind: 'custom', name: 'Blood sugar', unit: 'mg/dL', times: [] });
    await add({ kind: 'custom', name: 'Weight', unit: 'kg', times: [] });
    const old = await add({ kind: 'custom', name: 'Weight (old scale)', unit: 'kg', times: [] });
    for (const item of ['blood sugar', '  BLOOD   SUGAR ', 'sugar'])
      expect((await log(a, { kind: 'other', item, value: 110 })).structuredContent.name).toBe(
        'Blood sugar',
      );
    // An exact name wins over a longer one that contains it.
    expect(
      (await log(a, { kind: 'other', item: 'weight', value: 70 })).structuredContent.name,
    ).toBe('Weight');
    const many = await log(a, { kind: 'other', item: 'scale weight', value: 70 });
    expect(many.structuredContent.name).toBe('Weight (old scale)');
    const unclear = await log(a, { kind: 'other', item: 'e', value: 70 });
    expect(refused(unclear)).toEqual([
      true,
      'item_not_found',
      "'e' could be Weight, Weight (old scale). Name one.",
    ]);
    expect(unclear.structuredContent.error.candidates).toEqual(['Weight', 'Weight (old scale)']);
    expect(text(await log(a, { kind: 'other', item: 'pills', value: 1 }))).toBe(
      "No item is called 'pills'. The items are: Blood sugar, Weight, Weight (old scale).",
    );
    expect(text(await log(a, { kind: 'other', value: 1 }))).toBe(
      'Name the item. The items are: Blood sugar, Weight, Weight (old scale).',
    );
    const before = await count('custom_entry');
    expect((await owner.req('DELETE', `/api/schedule/${old.id}`, { version: 1 })).status).toBe(200);
    expect(text(await log(a, { kind: 'other', item: 'old scale', value: 70 }))).toBe(
      "No item is called 'old scale'. The items are: Blood sugar, Weight.",
    );
    expect(await count('custom_entry')).toBe(before);
  });
});

describe('CK-1421 times', () => {
  it("FR-1421: no time is now; HH:MM is Dad's time, whatever zone the member is in", async () => {
    const { a } = await world();
    await log(a, { kind: 'urine', ml: 100 });
    // A member in California says "at 8 am": it is 8 AM in Karachi, 03:00 UTC.
    const eight = await log(a, { kind: 'urine', ml: 200, time: '08:00' });
    expect(text(eight)).toBe("Saved: urine 200 mL at 8:00 AM (Dad's time). Today's total 300 mL.");
    // Their assistant worked it out instead: 1:15 AM in Los Angeles is 2:15 PM in Karachi.
    const zoned = await log(a, { kind: 'urine', ml: 300, time: '2026-12-06T01:15:00-08:00' });
    expect(zoned.structuredContent).toMatchObject({ date: '2026-12-06', time: '14:15' });
    const short = await log(a, { kind: 'urine', ml: 50, time: '8:05' });
    expect(short.structuredContent.time).toBe('08:05');
    const { results } = await rows('measurement');
    expect(results.map((m) => m.taken_at)).toEqual([
      '2026-12-06T12:00:00.000Z',
      '2026-12-06T03:00:00.000Z',
      '2026-12-06T09:15:00.000Z',
      '2026-12-06T03:05:00.000Z',
    ]);
  });

  it('FR-1421: a time later than now is refused', async () => {
    const { a } = await world();
    const late = await log(a, { kind: 'urine', ml: 200, time: '20:30' });
    expect(refused(late)).toEqual([
      true,
      'invalid_input',
      "8:30 PM is later than now in Dad's time (5:00 PM).",
    ]);
    // 8 AM in Los Angeles is 9 PM in Karachi: later than now there, though not by the clock here.
    expect(text(await log(a, { kind: 'urine', ml: 200, time: '2026-12-06T08:00:00-08:00' }))).toBe(
      "9:00 PM is later than now in Dad's time (5:00 PM).",
    );
    expect(text(await log(a, { kind: 'urine', ml: 200, time: '2026-12-07 08:00' }))).toBe(
      "2026-12-07 8:00 AM is later than now in Dad's time (5:00 PM).",
    );
    // Yesterday's 11 PM, said without its date at 5 PM today.
    expect(text(await log(a, { kind: 'urine', ml: 200, time: '23:00' }))).toBe(
      "11:00 PM is later than now in Dad's time (5:00 PM).",
    );
    expect(await count('measurement')).toBe(0);
  });

  it('FR-1421: an earlier day is saved on that day, as added later', async () => {
    const { a, owner } = await world();
    const r = await log(a, { kind: 'urine', ml: 200, time: '2026-12-05 23:00' });
    expect(text(r)).toBe(
      "Saved: urine 200 mL at 11:00 PM on 2026-12-05 (Dad's time), added later. Total on 2026-12-05 200 mL.",
    );
    expect(r.structuredContent).toMatchObject({ date: '2026-12-05', addedLater: true });
    const row = (await rows('measurement')).results[0]!;
    expect([row.care_date, row.taken_at]).toEqual(['2026-12-05', '2026-12-05T18:00:00.000Z']);
    const feed = (await owner.req('GET', '/api/history/activity')).body.entries;
    expect(feed[0]).toMatchObject({ kind: 'urine', late: true, date: '2026-12-05' });
  });

  it('FR-1421: outside the correction window, a date that does not exist and other forms are refused', async () => {
    const { a, advance } = await world();
    advance(40 * DAY);
    expect(refused(await log(a, { kind: 'urine', ml: 200, time: '2026-12-10 09:00' }))).toEqual([
      true,
      'too_old',
      'Days more than 30 days ago can no longer be changed.',
    ]);
    const help =
      "Give the time as HH:MM on a 24-hour clock in Dad's time, as YYYY-MM-DD HH:MM for an earlier day, or as a full time with its zone, like 2026-12-24T08:15:00+05:00.";
    for (const time of [
      '2027-02-30 09:00',
      '25:00',
      '8am',
      'yesterday 08:00',
      '2027-01-10T09:00:00',
      '2027-02-30T09:00:00Z',
    ])
      expect(refused(await log(a, { kind: 'urine', ml: 200, time }))).toEqual([
        true,
        'invalid_input',
        help,
      ]);
    expect(await count('measurement')).toBe(0);
  });
});

describe('CK-1423 request_id', () => {
  it('FR-1423: the same request_id again returns the first answer and saves nothing', async () => {
    const { a, advance } = await world();
    const args = { kind: 'urine', ml: 200, request_id: 'retry-1' };
    const first = await log(a, args);
    advance(5 * MIN);
    await log(a, { kind: 'urine', ml: 100 });
    const again = await log(a, args);
    expect(again).toEqual(first);
    expect(text(again)).toContain("Today's total 200 mL.");
    // Even with other words: the id is what makes it the same call.
    expect(await log(a, { kind: 'urine', ml: 999, request_id: 'retry-1' })).toEqual(first);
    expect(await count('measurement')).toBe(2);
    // NFR-1402: what is kept is the answer, with no token in it.
    const kept = (await rows('agent_request')).results;
    expect(kept).toHaveLength(1);
    expect(kept[0]!.answer).not.toContain(a.access);
  });

  it('FR-1423: two calls sent together save once', async () => {
    const { a } = await world();
    const args = { kind: 'urine', ml: 200, request_id: 'together' };
    const both = await Promise.all([log(a, args), log(a, args)]);
    expect(await count('measurement')).toBe(1);
    const saved = both.filter((r) => !r.isError);
    expect(saved.length).toBeGreaterThanOrEqual(1);
    for (const r of both.filter((x) => x.isError))
      expect(refused(r)).toEqual([
        true,
        'conflict_retry',
        'The first call with this request_id is still being saved. Try again in a moment.',
      ]);
    expect(await log(a, args)).toEqual(saved[0]);
    expect(await count('measurement')).toBe(1);
  });

  it("FR-1423: another connection's same id is its own; after 24 hours the id is new again", async () => {
    const { a, ayesha, advance } = await world();
    const hers = await connectAs(ayesha);
    const args = { kind: 'urine', ml: 200, request_id: 'same-id' };
    await log(a, args);
    expect((await log(hers, args)).structuredContent.by).toBe('Ayesha via Claude');
    expect(await count('measurement')).toBe(2);
    advance(23 * 60 * MIN);
    await log(a, args);
    expect(await count('measurement')).toBe(2);
    advance(61 * MIN);
    expect((await log(a, args)).structuredContent.saved).toBe(true);
    expect(await count('measurement')).toBe(3);
    // Kept 24 hours: the old rows are gone.
    expect(await count('agent_request')).toBe(1);
  });

  it('FR-1423: a refused call is not remembered, so the same id can be sent again, put right', async () => {
    const { a } = await world();
    expect((await log(a, { kind: 'urine', ml: 0, request_id: 'fix-me' })).isError).toBe(true);
    expect(await count('agent_request')).toBe(0);
    const ok = await log(a, { kind: 'urine', ml: 200, request_id: 'fix-me' });
    expect(ok.structuredContent.saved).toBe(true);
    expect(await count('measurement')).toBe(1);
    expect(refused(await log(a, { kind: 'urine', ml: 200, request_id: 'x'.repeat(101) }))).toEqual([
      true,
      'invalid_input',
      'request_id: 1 to 100 characters.',
    ]);
  });

  it('FR-1423: a first call that never answered is not run again', async () => {
    const { a, advance } = await world();
    const id = (await env.DB.prepare('SELECT id FROM agent_connection').first<string>('id'))!;
    await env.DB.prepare(
      'INSERT INTO agent_request (connection_id, request_id, created_at) VALUES (?, ?, ?)',
    )
      .bind(id, 'stuck', '2026-12-06T12:00:00.000Z')
      .run();
    advance(MIN);
    expect(refused(await log(a, { kind: 'urine', ml: 200, request_id: 'stuck' }))).toEqual([
      true,
      'conflict_retry',
      'The first call with this request_id did not finish. Read the day with get_day to see whether it was saved, then use a new request_id.',
    ]);
    expect(await count('measurement')).toBe(0);
  });

  it('FR-1423: undo_entry with the same request_id answers the same, not "already removed"', async () => {
    const { a } = await world();
    const { entry } = (await log(a, { kind: 'urine', ml: 200 })).structuredContent;
    const first = await undo(a, { entry, request_id: 'undo-1' });
    expect(first.structuredContent.removed).toBe(true);
    expect(await undo(a, { entry, request_id: 'undo-1' })).toEqual(first);
  });
});

describe('CK-1424 dry_run', () => {
  it('FR-1424: checks everything, saves nothing, tells no one, in the same shape', async () => {
    const { a, owner, add } = await world();
    await owner.req('POST', '/api/alerts/bp-limit', { systolic: 180, diastolic: null });
    await add({ kind: 'custom', name: 'Blood sugar', unit: 'mg/dL', times: [] });
    await log(a, { kind: 'urine', ml: 450 });
    const live = await listen();
    const real = await log(a, { kind: 'urine', ml: 100, time: '09:00' });
    await live.settle();
    const heard = live.heard.length;
    expect(heard).toBe(1);

    const dry = await log(a, { kind: 'urine', ml: 200, dry_run: true });
    expect(dry.isError).toBeUndefined();
    expect(text(dry)).toBe(
      "Not saved (dry run). Would save: urine 200 mL at 5:00 PM (Dad's time). Today's total would be 750 mL.",
    );
    expect(dry.structuredContent).toMatchObject({
      saved: false,
      removed: false,
      dryRun: true,
      entry: null,
      value: '200 mL',
      by: 'Omar via Claude',
      urineTotalMl: 750,
    });
    expect(Object.keys(dry.structuredContent).sort()).toEqual(
      Object.keys(real.structuredContent).sort(),
    );
    const bp = await log(a, { kind: 'bp', systolic: 190, diastolic: 95, dry_run: true });
    expect(text(bp)).toBe(
      "Not saved (dry run). Would save: BP 190/95 at 5:00 PM (Dad's time). At or above the family's alert limit (180/–).",
    );
    const sugar = await log(a, { kind: 'other', item: 'sugar', value: 110, dry_run: true });
    expect(text(sugar)).toBe(
      "Not saved (dry run). Would save: Blood sugar 110 mg/dL at 5:00 PM (Dad's time).",
    );
    // The refusals are the real ones.
    expect(refused(await log(a, { kind: 'urine', ml: 0, dry_run: true }))[1]).toBe('invalid_input');
    expect(text(await log(a, { kind: 'urine', ml: 5, time: '23:00', dry_run: true }))).toContain(
      'is later than now',
    );
    expect(refused(await log(a, { kind: 'other', item: 'pills', dry_run: true }))[1]).toBe(
      'item_not_found',
    );

    await live.settle();
    expect(live.heard.length).toBe(heard);
    live.close();
    expect(await count('measurement')).toBe(2);
    expect(await count('custom_entry')).toBe(0);
    expect(await count("alert_sent WHERE key = 'bp'")).toBe(0);
    expect((await owner.req('GET', '/api/today')).body.urineTotalMl).toBe(550);
  });

  it('FR-1424: a dry run is not remembered under its request_id', async () => {
    const { a } = await world();
    const args = { kind: 'urine', ml: 200, request_id: 'plan-then-do' };
    await log(a, { ...args, dry_run: true });
    expect(await count('agent_request')).toBe(0);
    expect((await log(a, args)).structuredContent.saved).toBe(true);
    expect(await count('measurement')).toBe(1);
  });

  it('FR-1424: undo_entry as a dry run removes nothing, and still refuses what it would refuse', async () => {
    const { a, owner } = await world();
    await log(a, { kind: 'urine', ml: 450 });
    const { entry } = (await log(a, { kind: 'urine', ml: 200 })).structuredContent;
    const live = await listen();
    const dry = await undo(a, { entry, dry_run: true });
    expect(text(dry)).toBe(
      "Not removed (dry run). Would remove: urine 200 mL at 5:00 PM (Dad's time). Today's total would be 450 mL.",
    );
    expect(dry.structuredContent).toMatchObject({ removed: false, dryRun: true, entry });
    await live.settle();
    expect(live.heard).toEqual([]);
    live.close();
    expect(await count('measurement WHERE removed_at IS NOT NULL')).toBe(0);
    const phone = await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 300 });
    expect(refused(await undo(a, { entry: phone.body.id, dry_run: true }))[1]).toBe('not_allowed');
    await undo(a, { entry });
    expect(refused(await undo(a, { entry, dry_run: true }))[1]).toBe('measurement_gone');
  });
});

describe('CK-1431 who made it', () => {
  it('FR-1431: the row stores the member, the connection and the client name', async () => {
    const { a, ownerId, add } = await world();
    await add({ kind: 'custom', name: 'Blood sugar', unit: 'mg/dL', times: [] });
    const id = (await env.DB.prepare('SELECT id FROM agent_connection').first<string>('id'))!;
    await log(a, { kind: 'urine', ml: 200 });
    await log(a, { kind: 'bp', systolic: 130, diastolic: 85 });
    await log(a, { kind: 'other', item: 'sugar', value: 110 });
    const made = [...(await rows('measurement')).results, ...(await rows('custom_entry')).results];
    expect(made).toHaveLength(3);
    for (const row of made)
      expect([row.recorded_by, row.via, row.agent_connection_id]).toEqual([
        ownerId,
        'agent:Claude',
        id,
      ]);
  });

  it('FR-1431: "Omar via Claude" on Today, History, All activity and the export; the report has the name only', async () => {
    const { a, owner, add } = await world();
    await add({ kind: 'custom', name: 'Blood sugar', unit: 'mg/dL', times: [] });
    await log(a, { kind: 'urine', ml: 200 });
    await log(a, { kind: 'bp', systolic: 130, diastolic: 85, note: 'after a walk' });
    await log(a, { kind: 'other', item: 'sugar', value: 110, note: 'before lunch' });
    await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 300 });
    const VIA = 'Omar via Claude';
    for (const path of ['/api/today', '/api/history/2026-12-06']) {
      const day = (await owner.req('GET', path)).body;
      expect(day.urine.map((m: Json) => m.by)).toEqual([VIA, 'Omar']);
      expect(day.bp.map((m: Json) => m.by)).toEqual([VIA]);
      expect(day.logs[0].entries.map((m: Json) => m.by)).toEqual([VIA]);
    }
    const day = (await owner.req('GET', '/api/history/2026-12-06')).body;
    expect(day.log.map((l: Json) => l.by).sort()).toEqual(['Omar', VIA, VIA, VIA]);
    const feed = (await owner.req('GET', '/api/history/activity')).body.entries as Json[];
    expect(
      feed
        .filter((e) => e.kind !== 'schedule')
        .map((e) => e.by)
        .sort(),
    ).toEqual(['Omar', VIA, VIA, VIA]);
    // FR-725: found by the member's name, as any entry of theirs.
    const found = (await owner.req('GET', '/api/history/activity?q=omar&what=urine')).body.entries;
    expect(found).toHaveLength(2);
    const exported = (await owner.req('GET', '/api/export')).text;
    expect(exported.split(VIA).length - 1).toBe(3);
    const report = (await owner.req('GET', '/api/report?from=2026-12-06&to=2026-12-06')).text;
    expect(report).toContain('after a walk');
    expect(report).not.toContain('Claude');
  });

  it("FR-1431: an undo is the member's, and what a phone puts back is the phone's", async () => {
    const { a, owner, ownerId } = await world();
    const { entry } = (await log(a, { kind: 'urine', ml: 200 })).structuredContent;
    await undo(a, { entry });
    const feed = (await owner.req('GET', '/api/history/activity')).body.entries as Json[];
    expect(feed.map((e) => [e.action, e.by])).toEqual([
      ['removed', 'Omar'],
      ['added', 'Omar via Claude'],
    ]);
    const back = await owner.req('POST', `/api/measurements/${entry}/restore`);
    expect(back.status).toBe(201);
    const row = await env.DB.prepare('SELECT * FROM measurement WHERE id = ?')
      .bind(back.body.id)
      .first<Json>();
    expect([row.recorded_by, row.via, row.agent_connection_id]).toEqual([ownerId, null, null]);
  });
});

describe('CK-1432 the rest of the app', () => {
  it('FR-1432: an open phone hears of a save and of an undo', async () => {
    const { a } = await world();
    const live = await listen();
    const { entry } = (await log(a, { kind: 'urine', ml: 200 })).structuredContent;
    await live.settle();
    expect(live.heard.map((m) => JSON.parse(m))).toEqual([{ type: 'changed' }]);
    await undo(a, { entry });
    await live.settle();
    expect(live.heard).toHaveLength(2);
    // A refusal changes nothing, so nobody is told.
    await log(a, { kind: 'urine', ml: 0 });
    await live.settle();
    expect(live.heard).toHaveLength(2);
    live.close();
  });
});

describe('CK-1430 answers', () => {
  it('FR-1430: arguments of the wrong type are a tool error in plain words, and nothing is saved', async () => {
    const { a } = await world();
    const r = await log(a, { kind: 'weight', ml: '200' });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('expected one of "urine"|"bp"|"other" at kind');
    expect(text(r)).toContain('expected number, received string at ml');
    expect((await undo(a, {})).isError).toBe(true);
    expect(await count('measurement')).toBe(0);
  });

  it('FR-1430: a failure inside a write tool says server_error, never the cause', async () => {
    const { a } = await world();
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    await env.DB.prepare('ALTER TABLE measurement RENAME TO measurement_gone').run();
    const r = await log(a, { kind: 'urine', ml: 200, request_id: 'broken' });
    expect(refused(r)).toEqual([
      true,
      'server_error',
      'Something went wrong on our side. Please try again.',
    ]);
    expect(JSON.stringify(r)).not.toMatch(/measurement|SQL|D1/i);
    expect(JSON.stringify(logged.mock.calls)).toContain('agent_tool_failed');
    expect(JSON.stringify(logged.mock.calls)).not.toContain(a.access);
    logged.mockRestore();
  });
});

describe('CK-1434 the rate limit', () => {
  it('FR-1434: a write over the limit is refused and saves nothing', async () => {
    const { a } = await world();
    await env.DB.prepare('UPDATE agent_connection SET window_start = ?, window_calls = 30')
      .bind('2026-12-06T11:59:40.000Z')
      .run();
    const r = await log(a, { kind: 'urine', ml: 200, request_id: 'over-the-limit' });
    expect(refused(r)).toEqual([
      true,
      'rate_limited',
      'Too many calls in a minute. Wait 40 seconds, then try again.',
    ]);
    expect(await count('measurement')).toBe(0);
    expect(await count('agent_request')).toBe(0);
  });
});

describe('NFR-1406 the migration', () => {
  it('NFR-1406: 0028 adds one table and two columns that may be empty', async () => {
    await world();
    const sql = (env.TEST_MIGRATIONS as { name: string; queries: string[] }[])
      .find((m) => m.name === '0028_agent_writes.sql')!
      .queries.join('\n');
    expect(sql.match(/CREATE TABLE/g)).toHaveLength(1);
    expect(sql.match(/ADD COLUMN \w+ TEXT\b(?! NOT NULL)/g)).toHaveLength(2);
    expect(sql).not.toMatch(/DROP|DELETE|UPDATE|RENAME|NOT NULL DEFAULT/i);
    // A phone's entry leaves the new columns empty.
    const cols = await env.DB.prepare(
      "SELECT name, \"notnull\" AS required FROM pragma_table_info('measurement') WHERE name = 'agent_connection_id'",
    ).first<Json>();
    expect(cols).toEqual({ name: 'agent_connection_id', required: 0 });
  });
});
