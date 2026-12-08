import { describe, expect, it } from 'vitest';
import { lastActive } from '../../src/web/format';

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
