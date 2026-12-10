import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { MIN, PIN, Phone, enterPin, freezeClock, joinAs, letInAs, setupCircle } from './helpers';

describe('CK-05 invite link and PIN', () => {
  it('FR-005: a valid link shows only the recipient name', async () => {
    const { token } = await setupCircle();
    const r = await new Phone().req('POST', '/api/invite/lookup', { token: token });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ recipientName: 'Dad' });
    expect(r.text).not.toContain('Omar');
  });

  it('FR-005: a wrong PIN response does not reveal member names', async () => {
    const { token } = await setupCircle();
    const r = await enterPin(new Phone(), token, '000000');
    expect(r.status).toBe(401);
    expect(r.text).not.toContain('Omar');
  });

  it('FR-006: the correct PIN lists active members and gives a join ticket', async () => {
    const { token } = await setupCircle();
    const r = await enterPin(new Phone(), token);
    expect(r.status).toBe(200);
    expect(r.body.members.map((m: { name: string }) => m.name)).toEqual(['Omar']);
    expect(r.body.joinTicket).toMatch(/^\d+\.[0-9a-f]{64}$/);
  });

  it('FR-023: unknown token and no-circle-yet both say the link no longer works, with no circle data', async () => {
    const before = await new Phone().req('POST', '/api/invite/lookup', {
      token: 'abcdefghijklmnopqrstuvwxyz012345',
    });
    expect(before.status).toBe(404);
    expect(before.body.error.code).toBe('invite_invalid');
    await setupCircle();
    const after = await new Phone().req('POST', '/api/invite/lookup', {
      token: 'abcdefghijklmnopqrstuvwxyz012345',
    });
    expect(after.status).toBe(404);
    expect(after.text).not.toContain('Dad');
    expect((await enterPin(new Phone(), 'short', PIN)).body.error.code).toBe('invite_invalid');
  });
});

describe('CK-06 joining', () => {
  it('FR-007: one person can be signed in on two phones as the same member', async () => {
    const { owner, token, ownerId } = await setupCircle();
    const b = new Phone();
    // FR-057: the second phone is let in by an admin (here the owner, from the first phone).
    expect((await letInAs(owner, b, token, ownerId)).status).toBe(201);
    expect((await owner.req('GET', '/api/me')).body.member.id).toBe(ownerId);
    expect((await b.req('GET', '/api/me')).body.member.id).toBe(ownerId);
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM member').first<{ n: number }>();
    expect(n?.n).toBe(1);
  });

  it('FR-008: a new name creates a non-admin member and signs them in', async () => {
    const { token } = await setupCircle();
    const p = new Phone();
    expect((await joinAs(p, token, { newName: '  Ayesha ' })).status).toBe(201);
    expect((await p.req('GET', '/api/me')).body.member).toMatchObject({
      name: 'Ayesha',
      isAdmin: false,
    });
  });

  it('FR-008: invalid names are refused with a reason', async () => {
    const { token } = await setupCircle();
    for (const [newName, reason] of [
      ['   ', 'empty'],
      ['x'.repeat(31), 'too_long'],
      ['🙂', 'no_letters'],
    ]) {
      const r = await joinAs(new Phone(), token, { newName: newName! });
      expect(r.status).toBe(400);
      expect(r.body.error).toMatchObject({ code: 'name_invalid', reason });
    }
  });

  it('FR-009: a duplicate name (case and space variants) is refused and offers that member', async () => {
    const { token, ownerId } = await setupCircle();
    const r = await joinAs(new Phone(), token, { newName: ' OMAR ' });
    expect(r.status).toBe(409);
    expect(r.body.error).toMatchObject({ code: 'name_taken', existingMemberId: ownerId });
  });

  it('FR-009: two people adding the same new name at once make one member', async () => {
    const { token } = await setupCircle();
    const a = new Phone();
    const b = new Phone();
    const [ta, tb] = await Promise.all([enterPin(a, token), enterPin(b, token)]);
    const results = await Promise.all([
      a.req('POST', '/api/invite/join', {
        token: token,
        joinTicket: ta.body.joinTicket,
        newName: 'Sara',
      }),
      b.req('POST', '/api/invite/join', {
        token: token,
        joinTicket: tb.body.joinTicket,
        newName: 'sara',
      }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const n = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM member WHERE name_key = 'sara'",
    ).first<{
      n: number;
    }>();
    expect(n?.n).toBe(1);
  });

  it('FR-008: a double-tap on join with the same name leaves one member', async () => {
    const { token } = await setupCircle();
    const p = new Phone();
    const t = await enterPin(p, token);
    const body = { joinTicket: t.body.joinTicket, newName: 'Mom' };
    const first = await p.req('POST', '/api/invite/join', { token: token, ...body });
    const second = await p.req('POST', '/api/invite/join', { token: token, ...body });
    expect(first.status).toBe(201);
    expect(second.status).toBe(409);
    const n = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM member WHERE name_key = 'mom'",
    ).first<{
      n: number;
    }>();
    expect(n?.n).toBe(1);
  });

  it('join ticket expires after 10 minutes', async () => {
    const advance = freezeClock();
    const { token } = await setupCircle();
    const p = new Phone();
    const t = await enterPin(p, token);
    advance(11 * MIN);
    const r = await p.req('POST', '/api/invite/join', {
      token: token,
      joinTicket: t.body.joinTicket,
      newName: 'Late',
    });
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe('ticket_expired');
  });

  it('a forged join ticket is refused', async () => {
    const { token } = await setupCircle();
    const r = await new Phone().req('POST', '/api/invite/join', {
      token: token,
      joinTicket: `${Date.parse('2030-01-01')}.${'0'.repeat(64)}`,
      newName: 'Eve',
    });
    expect(r.status).toBe(401);
  });

  it('FR-024: the 21st member is refused', async () => {
    const { token } = await setupCircle();
    for (let i = 1; i < 20; i++) {
      expect((await joinAs(new Phone(`198.51.100.${i}`), token, { newName: `P${i}` })).status).toBe(
        201,
      );
    }
    const r = await joinAs(new Phone('198.51.100.99'), token, { newName: 'P21' });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('circle_full');
  });

  it('signed out: the person rejoins as their existing name on the same phone', async () => {
    const { owner, token, ownerId } = await setupCircle();
    expect((await owner.req('POST', '/api/logout')).status).toBe(200);
    expect((await owner.req('GET', '/api/me')).status).toBe(401);
    expect((await joinAs(owner, token, { memberId: ownerId })).status).toBe(201);
    expect((await owner.req('GET', '/api/me')).body.member.id).toBe(ownerId);
  });

  it('FR-057: cookies cleared: the phone is new, so the existing name needs an admin', async () => {
    const { owner, token, ownerId } = await setupCircle();
    owner.cookies.clear();
    const r = await joinAs(owner, token, { memberId: ownerId });
    expect(r.status).toBe(403);
    expect(r.body.error).toMatchObject({ code: 'phone_not_known', memberName: 'Omar' });
  });
});

describe('CK-07 PIN lockout', () => {
  it('FR-010: counts down, locks on the 5th wrong PIN, refuses even the right PIN, then reopens after 15 minutes', async () => {
    const advance = freezeClock();
    const { token } = await setupCircle();
    const p = new Phone();
    for (const left of [4, 3, 2, 1]) {
      const r = await enterPin(p, token, '000000');
      expect(r.status).toBe(401);
      expect(r.body.error.triesLeft).toBe(left);
      expect(r.body.error.message).toContain(`${left} ${left === 1 ? 'try' : 'tries'} left`);
    }
    const fifth = await enterPin(p, token, '000000');
    expect(fifth.status).toBe(429);
    expect(fifth.body.error.code).toBe('pin_locked');
    expect(Date.parse(fifth.body.error.retryAt)).toBe(Date.parse('2026-12-06T12:15:00Z'));

    expect((await enterPin(p, token)).status).toBe(429);
    advance(14 * MIN);
    expect((await enterPin(p, token)).status).toBe(429);
    advance(2 * MIN);
    expect((await enterPin(p, token)).status).toBe(200);
  });

  it('FR-010: the lock is per phone; another phone can still try', async () => {
    const { token } = await setupCircle();
    const p = new Phone('203.0.113.7');
    for (let i = 0; i < 5; i++) await enterPin(p, token, '000000');
    expect((await enterPin(p, token)).status).toBe(429);
    expect((await enterPin(new Phone('203.0.113.8'), token)).status).toBe(200);
  });

  it('FR-010: a correct PIN resets the count', async () => {
    const { token } = await setupCircle();
    const p = new Phone();
    for (let i = 0; i < 4; i++) await enterPin(p, token, '000000');
    expect((await enterPin(p, token)).status).toBe(200);
    const r = await enterPin(p, token, '000000');
    expect(r.body.error.triesLeft).toBe(4);
  });

  it('per-address ceiling: 20 wrong PINs from one address lock it even across cleared cookies', async () => {
    const { token } = await setupCircle();
    for (let i = 0; i < 20; i++) {
      const fresh = new Phone('192.0.2.50'); // new phone each time = cookies cleared
      await enterPin(fresh, token, '000000');
    }
    const r = await enterPin(new Phone('192.0.2.50'), token);
    expect(r.status).toBe(429);
    expect((await enterPin(new Phone('192.0.2.51'), token)).status).toBe(200);
  });
});

describe('FR-026 lockout cannot be raced or side-stepped', () => {
  it('FR-026: 12 parallel wrong PINs from one phone: at most 5 are checked, then it is locked', async () => {
    const { token } = await setupCircle();
    const p = new Phone('203.0.113.60');
    await enterPin(p, token, '000000'); // sets the device cookie
    const rs = await Promise.all(Array.from({ length: 12 }, () => enterPin(p, token, '000000')));
    const wrong = rs.filter((r) => r.status === 401).length;
    expect(wrong).toBeLessThanOrEqual(3); // 1 before + at most 3 more, the 5th locks
    expect((await enterPin(p, token)).status).toBe(429);
  });

  it('FR-026: cookieless guesses from rotating IPv6 addresses in one /64 share a limit', async () => {
    const { token } = await setupCircle();
    for (let i = 0; i < 20; i++)
      await enterPin(new Phone(`2001:db8:1:2::${i + 1}`), token, '000000');
    expect((await enterPin(new Phone('2001:db8:1:2:ffff::9'), token)).status).toBe(429);
    expect((await enterPin(new Phone('2001:db8:9:9::1'), token)).status).toBe(200);
  });

  it('FR-026: 30 wrong PINs across many networks lock joining for the whole circle', async () => {
    const { token } = await setupCircle();
    for (let i = 0; i < 30; i++) await enterPin(new Phone(`198.51.100.${i + 1}`), token, '000000');
    const r = await enterPin(new Phone('198.51.100.200'), token);
    expect(r.status).toBe(429);
    expect(r.body.error.code).toBe('pin_locked');
  });
});

describe('FR-041 the invite token is never in an API address', () => {
  it('FR-041: lookup, PIN and join take the token in the body; the old token paths are gone', async () => {
    const { token } = await setupCircle();
    const p = new Phone('203.0.113.70');
    expect((await p.req('POST', '/api/invite/lookup', { token })).body).toEqual({
      recipientName: 'Dad',
    });
    expect((await joinAs(p, token, { newName: 'Sara' })).status).toBe(201);

    const q = new Phone('203.0.113.71');
    for (const [method, path] of [
      ['GET', `/api/invite/${token}`],
      ['POST', `/api/invite/${token}/pin`],
      ['POST', `/api/invite/${token}/join`],
    ] as const) {
      const r = await q.req(method, path, { pin: PIN });
      expect(r.status).toBe(404);
      expect(r.body.error.code).toBe('not_found');
      expect(r.text).not.toContain('Dad');
    }
    expect((await q.req('POST', '/api/invite/lookup', {})).body.error.code).toBe('invalid_input');
  });
});
