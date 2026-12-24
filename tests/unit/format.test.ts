import { describe, expect, it } from 'vitest';
import { dateWithYear, lastActive, monthDay, shortDate } from '../../src/web/format';

describe('FR-013: last active wording', () => {
  const now = new Date('2026-12-06T12:00:00Z');
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  it.each([
    [null, 'Not active yet'],
    [ago(30_000), 'Active now'],
    [ago(5 * 60_000), 'Active 5 min ago'],
    [ago(60 * 60_000), 'Active 1 hour ago'],
    [ago(3 * 3_600_000), 'Active 3 hours ago'],
    [ago(30 * 3_600_000), 'Active yesterday'],
    [ago(4 * 86_400_000), 'Active 4 days ago'],
  ])('%s → %s', (iso, text) => {
    expect(lastActive(iso, now)).toBe(text);
  });
});

describe('FR-035: a pasted invite link', () => {
  const T = 'aB3_-xYz09QwErTy12345a';
  it.each([
    [`https://care.example/join/${T}`, T],
    [`  https://care.example/join/${T}/  `, T],
    [`care.example/join/${T}?x=1`, T],
    [`/join/${T}`, T],
    ['https://care.example/', null],
    ['hello', null],
    ['https://care.example/join/', null],
    [`https://care.example/join/${T}/extra`, null],
  ])('%s → %s', async (text, token) => {
    const { inviteTokenFrom } = await import('../../src/web/format');
    expect(inviteTokenFrom(text)).toBe(token);
  });
});

describe('IMP-261: the server’s clock, not the phone’s', () => {
  it('FR-013, FR-108: "last active" and "5 min ago" are right on a phone with a wrong clock', async () => {
    const { ago } = await import('../../src/web/format');
    const { syncClock } = await import('../../src/web/clock');
    // The phone is 3 hours behind the server.
    const server = Date.now() + 3 * 3_600_000;
    syncClock(new Date(server).toISOString());
    const seen = new Date(server - 5.5 * 60_000).toISOString();
    expect(lastActive(seen)).toBe('Active 5 min ago');
    expect(ago(seen)).toBe('5 min ago');
    syncClock(new Date().toISOString());
  });
});

describe('CK-737 one date format (IMP-269)', () => {
  it('FR-737: weekday, month, day; the year only where it matters', () => {
    expect(shortDate('2026-12-07')).toBe('Mon, Dec 7');
    expect(dateWithYear('2026-12-07')).toBe('Mon, Dec 7, 2026');
    expect(monthDay('2026-12-07')).toBe('Dec 7');
  });
});
