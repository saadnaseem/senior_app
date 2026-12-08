// 004 FR-320 (improvements IMP-021): notes on BP readings and urine entries.
import { describe, expect, it } from 'vitest';
import { MIN, freezeClock, setupCircle } from './helpers';

async function circle() {
  // 07:00 in Karachi.
  const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z'));
  const c = await setupCircle();
  return { ...c, advance };
}

describe('CK-320 notes on BP and urine', () => {
  it('FR-320: a note is saved, trimmed and shown on Today, the day log and All activity', async () => {
    const { owner } = await circle();
    const bp = await owner.req('POST', '/api/measurements', {
      kind: 'bp',
      systolic: 128,
      diastolic: 82,
      pulse: 70,
      note: '  left arm  ',
    });
    expect(bp.status).toBe(201);
    expect(bp.body.note).toBe('left arm');
    const u = await owner.req('POST', '/api/measurements', {
      kind: 'urine',
      volumeMl: 250,
      note: 'in the night',
    });
    expect(u.body.note).toBe('in the night');
    const plain = await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 100 });
    expect(plain.body.note).toBeNull();

    const today = (await owner.req('GET', '/api/today')).body;
    expect(today.bp[0].note).toBe('left arm');
    expect(today.urine.map((m: { note: string | null }) => m.note)).toEqual(['in the night', null]);
    const log = (await owner.req('GET', `/api/history/${today.date}`)).body.log as {
      value: string;
    }[];
    expect(log.map((e) => e.value)).toEqual([
      '128/82 · pulse 70 (“left arm”)',
      '250 mL (“in the night”)',
      '100 mL',
    ]);
    const feed = (await owner.req('GET', '/api/history/activity')).body.entries as {
      value: string;
    }[];
    expect(feed.map((e) => e.value)).toContain('128/82 · pulse 70 (“left arm”)');
  });

  it('FR-320: a note longer than 80 characters is refused and nothing is saved', async () => {
    const { owner } = await circle();
    const r = await owner.req('POST', '/api/measurements', {
      kind: 'urine',
      volumeMl: 250,
      note: 'x'.repeat(81),
    });
    expect(r.status).toBe(400);
    expect((await owner.req('GET', '/api/today')).body.urine).toHaveLength(0);
  });

  it('FR-320: Edit replaces or clears the note; Undo after Remove puts it back', async () => {
    const { owner, advance } = await circle();
    const m = (
      await owner.req('POST', '/api/measurements', {
        kind: 'bp',
        systolic: 120,
        diastolic: 80,
        note: 'left arm',
      })
    ).body;
    advance(2 * MIN);
    const edited = await owner.req('PUT', `/api/measurements/${m.id}`, {
      kind: 'bp',
      systolic: 122,
      diastolic: 80,
      note: 'right arm',
    });
    expect(edited.body.note).toBe('right arm');
    const cleared = await owner.req('PUT', `/api/measurements/${edited.body.id}`, {
      kind: 'bp',
      systolic: 122,
      diastolic: 80,
      note: '',
    });
    expect(cleared.body.note).toBeNull();

    const u = (
      await owner.req('POST', '/api/measurements', {
        kind: 'urine',
        volumeMl: 300,
        note: 'in the night',
      })
    ).body;
    await owner.req('DELETE', `/api/measurements/${u.id}`);
    const back = await owner.req('POST', `/api/measurements/${u.id}/restore`);
    expect(back.body.note).toBe('in the night');
    const t = (await owner.req('GET', '/api/today')).body;
    expect(t.urine[0].note).toBe('in the night');
    expect(t.bp[0].note).toBeNull();
  });

  it("FR-320: a BP check's note shows on its dose row, in the export and the report", async () => {
    const { owner, advance } = await circle();
    const item = (
      await owner.req('POST', '/api/schedule', { kind: 'bp', name: 'BP check', times: ['08:00'] })
    ).body;
    advance(65 * MIN);
    const dose = (await owner.req('GET', '/api/today')).body.doses[0];
    await owner.req('POST', '/api/measurements', {
      kind: 'bp',
      systolic: 140,
      diastolic: 90,
      note: 'after a walk',
      dose: { itemId: item.id, at: dose.at },
    });
    const t = (await owner.req('GET', '/api/today')).body;
    expect(t.doses[0].record).toMatchObject({ reading: '140/90', reason: 'after a walk' });

    const ex = (await owner.req('GET', '/api/export')).body;
    expect(ex.readings[0].note).toBe('after a walk');
    const rep = (await owner.req('GET', `/api/report?from=${t.date}&to=${t.date}`)).body;
    expect(rep.bp[0].note).toBe('after a walk');
  });
});
