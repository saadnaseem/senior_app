import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { Phone, freezeClock, joinAs, setupCircle } from './helpers';

const MIN = 60_000;

async function circle() {
  // 07:00 in Karachi.
  const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z'));
  const c = await setupCircle();
  const ayesha = new Phone('203.0.113.2');
  await joinAs(ayesha, c.token, { newName: 'Ayesha' });
  return { ...c, ayesha, advance };
}

describe('CK-42 measurements', () => {
  it('FR-302/FR-303: urine entries add up for the care day', async () => {
    const { owner, ayesha, advance } = await circle();
    expect(
      (await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 300 })).status,
    ).toBe(201);
    advance(60 * MIN);
    await ayesha.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 250 });
    const t = (await owner.req('GET', '/api/today')).body;
    expect(t.urineTotalMl).toBe(550);
    expect(t.urine.map((m: { volumeMl: number; by: string }) => [m.volumeMl, m.by])).toEqual([
      [300, 'Omar'],
      [250, 'Ayesha'],
    ]);
    // Past Dad's midnight (19:00Z) the total starts again.
    advance(17 * 60 * MIN); // 01:00 the next day in Karachi
    expect((await owner.req('GET', '/api/today')).body.urineTotalMl).toBe(0);
  });

  it('FR-301/FR-304: BP readings with optional pulse', async () => {
    const { owner } = await circle();
    const r = await owner.req('POST', '/api/measurements', {
      kind: 'bp',
      systolic: 132,
      diastolic: 84,
      pulse: 72,
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      kind: 'bp',
      systolic: 132,
      diastolic: 84,
      pulse: 72,
      by: 'Omar',
    });
    await owner.req('POST', '/api/measurements', { kind: 'bp', systolic: 128, diastolic: 80 });
    const bp = (await owner.req('GET', '/api/today')).body.bp;
    expect(bp.map((m: { pulse: number | null }) => m.pulse)).toEqual([72, null]);
  });

  it.each([
    [
      { kind: 'bp', systolic: 120, diastolic: 130 },
      'diastolic',
      'The top number should be higher than the bottom one.',
    ],
    [{ kind: 'bp', systolic: 300, diastolic: 80 }, 'systolic', 'Top number: 50 to 260.'],
    [
      { kind: 'bp', systolic: 120, diastolic: 80, pulse: 10 },
      'pulse',
      'Pulse: 30 to 220, or leave it empty.',
    ],
    [{ kind: 'urine', volumeMl: 0 }, 'volumeMl', 'Amount in mL: whole numbers, 1 to 2,000.'],
    [{ kind: 'urine', volumeMl: 2500 }, 'volumeMl', 'Amount in mL: whole numbers, 1 to 2,000.'],
  ])('FR-308: refuses %j', async (body, field, message) => {
    const { owner } = await circle();
    const r = await owner.req('POST', '/api/measurements', body);
    expect(r.status).toBe(400);
    expect(r.body.error).toMatchObject({ code: 'invalid_input', fields: [field], message });
  });

  it('FR-306: an earlier time is kept; the future and days before the chart are refused', async () => {
    const { owner } = await circle();
    const ok = await owner.req('POST', '/api/measurements', {
      kind: 'urine',
      volumeMl: 200,
      takenAt: '2026-12-06T01:00:00Z',
    });
    expect(ok.body.takenAt).toBe('2026-12-06T01:00:00.000Z');
    const post = async (takenAt: string) =>
      (await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 200, takenAt })).body
        .error.code;
    expect(await post('2026-12-06T03:00:00Z')).toBe('invalid_input'); // future
    expect(await post('2026-12-05T18:00:00Z')).toBe('day_unknown'); // before the chart started
  });

  it('FR-307: remove hides it and keeps it; closed after 30 days (008)', async () => {
    const { owner, ayesha, advance } = await circle();
    const m = (await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 300 })).body;
    expect((await ayesha.req('DELETE', `/api/measurements/${m.id}`)).status).toBe(200);
    expect((await owner.req('GET', '/api/today')).body.urineTotalMl).toBe(0);
    expect((await owner.req('DELETE', `/api/measurements/${m.id}`)).body.error.code).toBe(
      'measurement_gone',
    );
    const row = await env.DB.prepare('SELECT removed_at, removed_by FROM measurement WHERE id = ?')
      .bind(m.id)
      .first<{ removed_at: string; removed_by: string }>();
    expect(row?.removed_at).not.toBeNull();
    await expect(env.DB.prepare('DELETE FROM measurement').run()).rejects.toThrow(/never deleted/);

    const old = (await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 100 }))
      .body;
    advance(31 * 24 * 60 * MIN);
    expect((await owner.req('DELETE', `/api/measurements/${old.id}`)).body.error.code).toBe(
      'too_old',
    );
  });

  it('FR-305: a reading completes a scheduled BP check; a second one is refused and not saved', async () => {
    const { owner, ayesha, advance } = await circle();
    const item = (
      await owner.req('POST', '/api/schedule', { kind: 'bp', name: 'BP check', times: ['08:00'] })
    ).body;
    advance(65 * MIN);
    const dose = (await owner.req('GET', '/api/today')).body.doses[0];
    const r = await ayesha.req('POST', '/api/measurements', {
      kind: 'bp',
      systolic: 140,
      diastolic: 90,
      dose: { itemId: item.id, at: dose.at },
    });
    expect(r.status).toBe(201);
    const t = (await owner.req('GET', '/api/today')).body;
    expect(t.doses[0]).toMatchObject({
      state: 'given',
      record: { by: 'Ayesha', reading: '140/90' },
    });

    const again = await owner.req('POST', '/api/measurements', {
      kind: 'bp',
      systolic: 120,
      diastolic: 80,
      dose: { itemId: item.id, at: dose.at },
    });
    expect(again.body.error).toMatchObject({ code: 'dose_taken', by: 'Ayesha' });
    expect((await owner.req('GET', '/api/today')).body.bp).toHaveLength(1);

    // Removing the reading reopens the check.
    await owner.req('DELETE', `/api/measurements/${r.body.id}`);
    expect((await owner.req('GET', '/api/today')).body.doses[0].state).toBe('due');
  });

  it('FR-305: a reading cannot complete a non-BP dose', async () => {
    const { owner, advance } = await circle();
    const item = (
      await owner.req('POST', '/api/schedule', {
        kind: 'insulin',
        name: 'Insulin',
        times: ['08:00'],
      })
    ).body;
    advance(65 * MIN);
    const dose = (await owner.req('GET', '/api/today')).body.doses[0];
    const r = await owner.req('POST', '/api/measurements', {
      kind: 'bp',
      systolic: 120,
      diastolic: 80,
      dose: { itemId: item.id, at: dose.at },
    });
    expect(r.body.error.code).toBe('dose_unknown');
  });

  it('measurements need a session', async () => {
    await circle();
    const stranger = new Phone('198.51.100.9');
    expect(
      (await stranger.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 1 })).status,
    ).toBe(401);
  });
});
