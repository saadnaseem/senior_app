// Audit of 2026-12-13 (IMP-166, IMP-170 to IMP-173): a long search, the evening summary's
// counting, Give all's server check, instants, and the blood pressure alert's limits.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { isInstant } from '../../src/shared/schemas';
import { setOutbound } from '../../src/worker/lib/outbound';
import { sendSummary } from '../../src/worker/lib/summary';
import { MIN, freezeClock, setupCircle } from './helpers';

// 6 Dec 07:00 in Karachi (UTC+5).
const START = Date.parse('2026-12-06T02:00:00Z');
const EIGHT = '2026-12-06T03:00:00.000Z';

async function family() {
  const advance = freezeClock(START);
  const c = await setupCircle();
  const add = (b: object) => c.owner.req('POST', '/api/schedule', b).then((r) => r.body);
  return { ...c, add, advance };
}

describe('008 FR-725 search (IMP-166)', () => {
  it('FR-725: a search of up to 60 characters, in any script, never fails', async () => {
    const { owner, add } = await family();
    const long = 'Hydroxychloroquine sulfate tablets extra';
    await add({ kind: 'medicine', name: long, times: ['08:00'] });
    const get = (q: string) => owner.req('GET', `/api/history/activity?q=${encodeURIComponent(q)}`);
    for (const q of ['a'.repeat(60), 'ب'.repeat(30), '%'.repeat(30), '_'.repeat(60)]) {
      const r = await get(q);
      expect(r.status).toBe(200);
      expect(r.body.entries).toEqual([]);
    }
    // Any case, and "%" and "_" are plain characters.
    expect((await get(long.toUpperCase())).body.entries).toHaveLength(1);
    expect((await get('hydroxy%')).body.entries).toEqual([]);
    expect((await get('h_droxy')).body.entries).toEqual([]);
  });
});

describe('006 FR-507 evening summary (IMP-170)', () => {
  it('FR-507: a dose given or skipped before its time is counted, not left out', async () => {
    const { owner, add, advance } = await family();
    const sent: string[] = [];
    setOutbound(async (url, init) => {
      if (url.includes('/sendMessage')) sent.push(JSON.parse(String(init?.body)).text as string);
      return Response.json({ ok: true });
    });
    await owner.req('POST', '/api/alerts/telegram', { chatId: '-1001234', chatTitle: 'Dad care' });
    const statin = await add({ kind: 'medicine', name: 'Statin', times: ['22:00'] });
    const aspirin = await add({ kind: 'medicine', name: 'Aspirin', times: ['22:30'] });
    advance(13 * 60 * MIN + 50 * MIN); // 8:50 PM
    const doses = (await owner.req('GET', '/api/today')).body.doses as {
      name: string;
      at: string;
    }[];
    const at = (n: string) => doses.find((d) => d.name === n)!.at;
    await owner.req('POST', '/api/doses', { itemId: statin.id, at: at('Statin'), status: 'given' });
    await owner.req('POST', '/api/doses', {
      itemId: aspirin.id,
      at: at('Aspirin'),
      status: 'skipped',
      reason: 'Doctor said to hold it',
    });
    sent.length = 0;
    expect(await sendSummary(env, START + 14 * 60 * MIN + 5 * MIN)).toBe('sent'); // 9:05 PM
    const lines = sent[0]!.split('\n');
    expect(lines).toContain('Doses: 1 of 2 given · 1 skipped');
    expect(lines).toContain('Skipped: Aspirin 10:30 PM (Doctor said to hold it)');
    expect(sent[0]).not.toContain('Nothing was logged');
    expect(sent[0]).not.toContain('Still to come');
  });
});

describe('003 FR-276 Give all on the server (IMP-171)', () => {
  it('FR-276: a time that is not due yet is refused; a repeat is not "someone else"', async () => {
    const { owner, add, advance } = await family();
    const a = await add({ kind: 'medicine', name: 'Amlodipine', times: ['08:00'] });
    const b = await add({ kind: 'medicine', name: 'Vitamin D', times: ['08:00'] });
    const doses = [a, b].map((i) => ({ itemId: i.id, at: EIGHT }));
    // 7:00 AM: an hour early.
    const early = await owner.req('POST', '/api/doses/all', { doses });
    expect(early.status).toBe(400);
    advance(70 * MIN); // 8:10 AM
    const first = await owner.req('POST', '/api/doses/all', { doses });
    expect(first.status).toBe(201);
    const again = await owner.req('POST', '/api/doses/all', { doses });
    expect(again.status).toBe(200);
    expect(again.body.alreadyMarked).toEqual([]);
    expect(again.body.doses.map((d: { record: { id: string } }) => d.record.id)).toEqual(
      first.body.doses.map((d: { record: { id: string } }) => d.record.id),
    );
  });
});

describe('instants (IMP-172)', () => {
  it('IMP-172: only a full date and time with its zone, on a day that exists', () => {
    for (const ok of ['2026-12-06T03:00:00.000Z', '2026-12-06T08:00:00+05:00', '2026-12-06T03:00Z'])
      expect(isInstant(ok)).toBe(true);
    for (const bad of [
      '2026-12-06 10:00',
      '2026-12-06T10:00',
      '2026-02-30T10:00:00Z',
      'Dec 13 2026',
      '12',
      '',
    ])
      expect(isInstant(bad)).toBe(false);
  });

  it('IMP-172: a reading with a time that has no zone is refused', async () => {
    const { owner } = await family();
    const r = await owner.req('POST', '/api/measurements', {
      kind: 'urine',
      volumeMl: 200,
      takenAt: '2026-12-06 06:30',
    });
    expect(r.status).toBe(400);
    expect(r.body.error.fields).toEqual(['takenAt']);
  });
});

describe('004 FR-340 blood pressure alert limits (IMP-173)', () => {
  it('FR-340: a bottom limit at or above the top limit is refused', async () => {
    const { owner } = await family();
    const bad = await owner.req('POST', '/api/alerts/bp-limit', { systolic: 100, diastolic: 120 });
    expect(bad.status).toBe(400);
    expect(bad.body.error.fields).toEqual(['diastolic']);
    const ok = await owner.req('POST', '/api/alerts/bp-limit', { systolic: 180, diastolic: 110 });
    expect(ok.status).toBe(200);
    expect(
      (await owner.req('POST', '/api/alerts/bp-limit', { systolic: null, diastolic: 110 })).status,
    ).toBe(200);
  });
});
