import { describe, expect, it } from 'vitest';
import { MIN, freezeClock, setupCircle } from './helpers';

// 002 FR-136 (IMP-096): Exercise is an Other item kept as Exercise.
describe('FR-136 Exercise items', () => {
  async function ready() {
    const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z')); // 07:00 in Karachi
    const { owner } = await setupCircle();
    return { owner, advance };
  }

  it('FR-136: an Exercise item works like Other and stays Exercise on Schedule, Today and the export', async () => {
    const { owner, advance } = await ready();
    const walk = await owner.req('POST', '/api/schedule', {
      kind: 'custom',
      exercise: true,
      name: 'Morning walk',
      unit: 'minutes',
      times: ['08:00'],
    });
    expect(walk.status).toBe(201);
    const pills = await owner.req('POST', '/api/schedule', {
      kind: 'medicine',
      name: 'Metformin',
      times: ['08:00'],
    });
    expect(pills.status).toBe(201);
    const other = await owner.req('POST', '/api/schedule', {
      kind: 'custom',
      name: 'Weight',
      times: ['08:00'],
    });
    expect(other.status).toBe(201);

    const items = (await owner.req('GET', '/api/schedule')).body.items as {
      name: string;
      kind: string;
      exercise: boolean;
    }[];
    const by = (n: string) => items.find((i) => i.name === n)!;
    expect(by('Morning walk')).toMatchObject({ kind: 'custom', exercise: true });
    expect(by('Metformin')).toMatchObject({ kind: 'medicine', exercise: false });
    expect(by('Weight')).toMatchObject({ kind: 'custom', exercise: false });

    advance(90 * MIN);
    const today = (await owner.req('GET', '/api/today')).body.doses as {
      name: string;
      itemId: string;
      at: string;
      exercise: boolean;
    }[];
    const dose = today.find((d) => d.name === 'Morning walk')!;
    expect(dose.exercise).toBe(true);
    expect(today.find((d) => d.name === 'Metformin')!.exercise).toBe(false);
    // Like Other with a unit: marked by saving its number.
    const r = await owner.req('POST', '/api/doses', {
      itemId: dose.itemId,
      at: dose.at,
      status: 'given',
    });
    expect(r.status).toBe(400);

    const exp = (await owner.req('GET', '/api/export')).body.items as {
      kind: string;
      versions: { name: string }[];
    }[];
    expect(exp.find((i) => i.versions[0]!.name === 'Morning walk')!.kind).toBe('exercise');
    expect(exp.find((i) => i.versions[0]!.name === 'Weight')!.kind).toBe('custom');
  });

  it('FR-136: "exercise" on a medicine is ignored', async () => {
    const { owner } = await ready();
    await owner.req('POST', '/api/schedule', {
      kind: 'medicine',
      exercise: true,
      name: 'Aspirin',
      times: ['08:00'],
    });
    const items = (await owner.req('GET', '/api/schedule')).body.items;
    expect(items[0]).toMatchObject({ kind: 'medicine', exercise: false });
  });
});
