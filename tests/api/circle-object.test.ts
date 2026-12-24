// 016 TG-1610: requests that arrive together at one circle's object. Its SQLite answers at once, so
// they interleave differently than on D1; the rules must hold either way.
import { beforeEach, describe, expect, it } from 'vitest';
import { inCircle, migrateCircle } from '../support/circle-object';
import { CirclePhone, services } from '../support/two-circles';
import { PIN, SETUP, enterPin, freezeClock } from './helpers';

const HOME = 'home';
beforeEach(async () => {
  freezeClock();
  services();
  await migrateCircle(HOME);
});

async function twoAdmins() {
  const owner = new CirclePhone('203.0.113.1', HOME);
  const token = String((await owner.req('POST', '/api/setup', SETUP)).body.inviteUrl).split(
    '/join/',
  )[1]!;
  const other = new CirclePhone('203.0.113.2', HOME);
  const { joinTicket } = (await enterPin(other, token, PIN)).body;
  const join = await other.req('POST', '/api/invite/join', {
    token,
    joinTicket,
    newName: 'Ayesha',
  });
  const otherId = join.body.memberId as string;
  const ownerId = (await owner.req('GET', '/api/me')).body.member.id as string;
  await owner.req('PATCH', `/api/members/${otherId}`, { isAdmin: true });
  return { owner, ownerId, other, otherId };
}

describe('016 TG-1610 requests at the same moment, inside one object', () => {
  it('001 FR-040: two admins removing each other: one succeeds and one admin is left', async () => {
    const { owner, ownerId, other, otherId } = await twoAdmins();
    const rs = await Promise.all([
      owner.req('DELETE', `/api/members/${otherId}`),
      other.req('DELETE', `/api/members/${ownerId}`),
    ]);
    const [won, lost] = rs.map((r) => r.status).sort();
    expect(won).toBe(200);
    expect([401, 409]).toContain(lost); // already signed out, or refused as the last admin
    const n = await inCircle(HOME, (db) =>
      db
        .prepare('SELECT COUNT(*) AS n FROM member WHERE is_admin = 1 AND removed_at IS NULL')
        .first('n'),
    );
    expect(n).toBe(1);
  });

  it('003 FR-206: ten taps on one dose from two phones: exactly one record', async () => {
    const { owner, other } = await twoAdmins();
    const item = (
      await owner.req('POST', '/api/schedule', {
        kind: 'medicine',
        name: 'Aspirin',
        times: ['08:00'],
        countToday: true,
      })
    ).body.id as string;
    const at = (await owner.req('GET', '/api/today')).body.doses[0].at as string;
    const taps = Array.from({ length: 10 }, (_, i) =>
      (i % 2 ? owner : other).req('POST', '/api/doses', { itemId: item, at, status: 'given' }),
    );
    const codes = (await Promise.all(taps)).map((r) => r.status);
    expect(codes.filter((s) => s === 201)).toHaveLength(1);
    expect(codes.filter((s) => s === 409)).toHaveLength(9);
    const n = await inCircle(HOME, (db) =>
      db.prepare('SELECT COUNT(*) AS n FROM dose_record').first('n'),
    );
    expect(n).toBe(1);
  });
});
