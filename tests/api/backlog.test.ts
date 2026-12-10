// Backlog 2026-12-10: setup codes are limited like PINs (001 FR-029); All activity search (008 FR-725).
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { MIN, Phone, SETUP, freezeClock, joinAs, setupCircle } from './helpers';

describe('CK-029 setup codes are limited', () => {
  it('FR-029: the 6th wrong code from one network is refused, then even the right one waits', async () => {
    const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z'));
    const p = new Phone('198.51.100.7');
    for (let i = 0; i < 5; i++) {
      const r = await p.req('POST', '/api/setup', { ...SETUP, setupCode: `nope${i}` });
      expect(r.body.error.code).toBe(i < 4 ? 'setup_code_wrong' : 'pin_locked');
    }
    const locked = await p.req('POST', '/api/setup', SETUP);
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe('pin_locked');
    // Another network is not blocked.
    const other = await new Phone('198.51.100.8').req('POST', '/api/setup', {
      ...SETUP,
      setupCode: 'wrong',
    });
    expect(other.body.error.code).toBe('setup_code_wrong');
    // After 15 minutes the right code works.
    advance(16 * MIN);
    expect((await p.req('POST', '/api/setup', SETUP)).status).toBe(201);
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM circle').first<{ n: number }>();
    expect(n?.n).toBe(1);
  });
});

describe('CK-725 All activity search (IMP-091)', () => {
  const lines = (body: {
    entries: { kind: string; action?: string; change?: string; by: string }[];
  }) => body.entries.map((x) => `${x.kind} ${x.action ?? x.change} ${x.by}`).sort();

  it('FR-725: finds an item by name, a person, and words in a note or reason; pages keep it', async () => {
    freezeClock(Date.parse('2026-12-06T02:00:00Z'));
    const { owner, token } = await setupCircle();
    const pills = (
      await owner.req('POST', '/api/schedule', {
        kind: 'medicine',
        name: 'Metformin',
        times: ['08:00'],
      })
    ).body;
    const ayesha = new Phone('203.0.113.2');
    await joinAs(ayesha, token, { newName: 'Ayesha' });
    const at = (await owner.req('GET', '/api/today')).body.doses[0].at;
    await ayesha.req('POST', '/api/doses', {
      itemId: pills.id,
      at,
      status: 'skipped',
      reason: 'Dad felt sick',
    });
    await owner.req('POST', '/api/measurements', {
      kind: 'urine',
      volumeMl: 300,
      note: 'dark colour',
    });
    await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 200 });
    const get = async (q: string) =>
      (await owner.req('GET', `/api/history/activity?q=${encodeURIComponent(q)}`)).body;
    // An item's name: its dose and its schedule change.
    expect(lines(await get('metFORmin'))).toEqual(['dose skipped Ayesha', 'schedule add Omar']);
    // A person.
    expect(lines(await get('ayesha'))).toEqual(['dose skipped Ayesha']);
    // Words from a reason or a note.
    expect(lines(await get('sick'))).toEqual(['dose skipped Ayesha']);
    expect(lines(await get('colour'))).toEqual(['urine added Omar']);
    // "%" and "_" are plain letters, not wildcards.
    expect((await get('%')).entries).toEqual([]);
    expect((await get('_')).entries).toEqual([]);
    // With another filter, both apply.
    expect(lines(await get('omar'))).toEqual([
      'schedule add Omar',
      'urine added Omar',
      'urine added Omar',
    ]);
    const both = (await owner.req('GET', '/api/history/activity?what=urine&q=colour')).body;
    expect(lines(both)).toEqual(['urine added Omar']);
    // A blank or overlong search is refused, not ignored.
    for (const q of ['   ', 'x'.repeat(61)]) {
      const r = await owner.req('GET', `/api/history/activity?q=${encodeURIComponent(q)}`);
      expect(r.status).toBe(400);
      expect(r.body.error.fields).toEqual(['q']);
    }
  });
});
