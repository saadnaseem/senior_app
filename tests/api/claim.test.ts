import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { DAY, Phone, SETUP, enterPin, freezeClock, joinAs, setupCircle } from './helpers';

/** A circle with Omar (admin, owner's phone) and Sara (member, her own phone). */
async function circle() {
  const s = await setupCircle();
  const sara = new Phone('203.0.113.70');
  expect((await joinAs(sara, s.token, { newName: 'Sara' })).status).toBe(201);
  const saraId = (await sara.req('GET', '/api/me')).body.member.id as string;
  return { ...s, sara, saraId };
}

async function ask(phone: Phone, token: string, memberId: string) {
  const p = await enterPin(phone, token);
  return phone.req('POST', '/api/invite/request', {
    token,
    joinTicket: p.body.joinTicket,
    memberId,
  });
}

const check = (phone: Phone, token: string, requestId: string) =>
  phone.req('POST', '/api/invite/request/check', { token, requestId });

describe('CK-056 phone mark', () => {
  it('FR-056: each phone gets its own HttpOnly mark for /api; only its hash is stored', async () => {
    const { owner, ownerId } = await setupCircle();
    const raw = owner.cookies.get('cc_phone');
    expect(raw).toMatch(/^[A-Za-z0-9_-]{22,}$/);
    const rows = await env.DB.prepare('SELECT * FROM member_phone').all<{ phone_hash: string }>();
    expect(rows.results).toHaveLength(1);
    expect(JSON.stringify(rows.results)).not.toContain(raw!);
    expect(rows.results[0]).toMatchObject({ member_id: ownerId });
  });

  it('FR-056: the cookie is HttpOnly, for /api, and lasts 400 days', async () => {
    const { token } = await setupCircle();
    const p = new Phone('203.0.113.72');
    const r = await enterPin(p, token);
    const sc = r.headers.getSetCookie().find((c) => c.startsWith('cc_phone='))!;
    expect(sc).toMatch(/HttpOnly/i);
    expect(sc).toMatch(/Path=\/api(;|$)/);
    expect(sc).toMatch(/Max-Age=34560000/);
  });
});

describe('CK-057 an existing name only on a known phone', () => {
  it('FR-057: a new phone cannot pick someone else; their own phone can, after signing out', async () => {
    const { token, sara, saraId } = await circle();
    const stranger = new Phone('203.0.113.73');
    const r = await joinAs(stranger, token, { memberId: saraId });
    expect(r.status).toBe(403);
    expect(r.body.error).toMatchObject({ code: 'phone_not_known', memberName: 'Sara' });
    expect(stranger.cookies.has('cc_session')).toBe(false);

    expect((await sara.req('POST', '/api/logout')).status).toBe(200);
    expect((await joinAs(sara, token, { memberId: saraId })).status).toBe(201);
    expect((await sara.req('GET', '/api/me')).body.member.name).toBe('Sara');
  });

  it('FR-057: the join list says which names have used this phone', async () => {
    const { token, sara, ownerId, saraId } = await circle();
    const list = (await enterPin(sara, token)).body.members;
    expect(list).toEqual([
      { id: ownerId, name: 'Omar', isAdmin: true, onThisPhone: false },
      { id: saraId, name: 'Sara', isAdmin: false, onThisPhone: true },
    ]);
  });

  it('FR-057: "Yes, I\'m Sara" after a duplicate new name is held to the same rule', async () => {
    const { token, saraId } = await circle();
    const stranger = new Phone('203.0.113.74');
    const dup = await joinAs(stranger, token, { newName: 'sara' });
    expect(dup.body.error).toMatchObject({ code: 'name_taken', existingMemberId: saraId });
    expect((await joinAs(stranger, token, { memberId: saraId })).status).toBe(403);
  });
});

describe('CK-058 asking an admin', () => {
  it('FR-058: the request names the admins and waits; only the phone that asked can pick it up', async () => {
    const { owner, token, saraId } = await circle();
    const tablet = new Phone('203.0.113.75');
    const r = await ask(tablet, token, saraId);
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ memberName: 'Sara', adminNames: ['Omar'] });
    expect((await check(tablet, token, r.body.requestId)).body).toEqual({ state: 'waiting' });

    // Another phone holding the id gets nothing.
    expect((await check(new Phone('203.0.113.76'), token, r.body.requestId)).status).toBe(404);
    expect(
      (await owner.req('POST', `/api/members/requests/${r.body.requestId}`, { letIn: true }))
        .status,
    ).toBe(200);
    expect((await check(new Phone('203.0.113.76'), token, r.body.requestId)).status).toBe(404);

    const ok = await check(tablet, token, r.body.requestId);
    expect(ok.status).toBe(201);
    expect((await tablet.req('GET', '/api/me')).body.member.name).toBe('Sara');
    // Used once: a second check is refused, but the phone is now Sara's for good.
    expect((await check(tablet, token, r.body.requestId)).body.error.code).toBe('request_gone');
    expect((await tablet.req('POST', '/api/logout')).status).toBe(200);
    expect((await joinAs(tablet, token, { memberId: saraId })).status).toBe(201);
  });

  it('FR-058: one request per phone; asking again replaces the first', async () => {
    const { owner, token, ownerId, saraId } = await circle();
    const tablet = new Phone('203.0.113.77');
    const first = await ask(tablet, token, saraId);
    const second = await ask(tablet, token, ownerId);
    expect((await check(tablet, token, first.body.requestId)).status).toBe(404);
    const list = await owner.req('GET', '/api/members/requests');
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({ id: second.body.requestId, memberName: 'Omar' });
  });

  it('FR-058: a request ends after 24 hours', async () => {
    const advance = freezeClock();
    const { owner, token, saraId } = await circle();
    const tablet = new Phone('203.0.113.78');
    const r = await ask(tablet, token, saraId);
    advance(DAY + 1);
    expect((await owner.req('GET', '/api/members/requests')).body).toEqual([]);
    const late = await owner.req('POST', `/api/members/requests/${r.body.requestId}`, {
      letIn: true,
    });
    expect(late.body.error.code).toBe('request_gone');
    expect((await check(tablet, token, r.body.requestId)).body.error.code).toBe('request_gone');
  });

  it('FR-058: asking needs a fresh PIN ticket', async () => {
    const { token, saraId } = await circle();
    const r = await new Phone('203.0.113.79').req('POST', '/api/invite/request', {
      token,
      joinTicket: `${Date.parse('2030-01-01')}.${'0'.repeat(64)}`,
      memberId: saraId,
    });
    expect(r.status).toBe(401);
  });
});

describe('CK-059 admins let in or decline', () => {
  it('FR-059: decline tells the phone, and it stays signed out', async () => {
    const { owner, token, saraId } = await circle();
    const tablet = new Phone('203.0.113.80');
    const r = await ask(tablet, token, saraId);
    expect(
      (await owner.req('POST', `/api/members/requests/${r.body.requestId}`, { letIn: false }))
        .status,
    ).toBe(200);
    expect((await check(tablet, token, r.body.requestId)).body).toEqual({ state: 'declined' });
    expect((await tablet.req('GET', '/api/me')).status).toBe(401);
    // Decided once: letting in afterwards is refused.
    const again = await owner.req('POST', `/api/members/requests/${r.body.requestId}`, {
      letIn: true,
    });
    expect(again.body.error.code).toBe('request_gone');
  });

  it('FR-059: only admins see or decide requests', async () => {
    const { token, sara, ownerId } = await circle();
    const r = await ask(new Phone('203.0.113.81'), token, ownerId);
    expect((await sara.req('GET', '/api/members/requests')).status).toBe(403);
    const no = await sara.req('POST', `/api/members/requests/${r.body.requestId}`, { letIn: true });
    expect(no.body.error.code).toBe('not_admin');
  });

  it('FR-059: a request for someone removed since is gone', async () => {
    const { owner, token, saraId } = await circle();
    const tablet = new Phone('203.0.113.82');
    const r = await ask(tablet, token, saraId);
    expect((await owner.req('DELETE', `/api/members/${saraId}`)).status).toBe(200);
    expect((await owner.req('GET', '/api/members/requests')).body).toEqual([]);
    expect((await check(tablet, token, r.body.requestId)).status).toBe(404);
  });
});

describe('CK-060 the owner gets back in', () => {
  const owner = (phone: Phone, token: string, memberId: string, setupCode: string) =>
    enterPin(phone, token).then((p) =>
      phone.req('POST', '/api/invite/owner', {
        token,
        joinTicket: p.body.joinTicket,
        memberId,
        setupCode,
      }),
    );

  it('FR-060: the setup code signs a new phone in as an admin', async () => {
    const { token, ownerId } = await setupCircle();
    const fresh = new Phone('203.0.113.83');
    expect((await owner(fresh, token, ownerId, 'nope')).body.error.code).toBe('setup_code_wrong');
    const ok = await owner(fresh, token, ownerId, SETUP.setupCode);
    expect(ok.status).toBe(201);
    expect((await fresh.req('GET', '/api/me')).body.member).toMatchObject({
      id: ownerId,
      isAdmin: true,
    });
  });

  it('FR-060: only for admins, and wrong codes lock like setup (FR-029)', async () => {
    const { token, saraId, ownerId } = await circle();
    const p = new Phone('203.0.113.84');
    expect((await owner(p, token, saraId, SETUP.setupCode)).body.error.code).toBe('not_admin');
    for (let i = 0; i < 4; i++)
      expect((await owner(p, token, ownerId, 'nope')).body.error.code).toBe('setup_code_wrong');
    expect((await owner(p, token, ownerId, 'nope')).body.error.code).toBe('pin_locked');
    expect((await owner(p, token, ownerId, SETUP.setupCode)).body.error.code).toBe('pin_locked');
  });
});

describe('CK-061 phones signed in before the change', () => {
  it('FR-061: opening the app records the phone, so it can sign back in later', async () => {
    const { owner, token, ownerId } = await setupCircle();
    // As if this phone signed in before claim-once: no record of it.
    await env.DB.prepare('DELETE FROM member_phone').run();
    expect((await owner.req('GET', '/api/me')).status).toBe(200);
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM member_phone WHERE member_id = ?')
      .bind(ownerId)
      .first<{ n: number }>();
    expect(n?.n).toBe(1);
    expect((await owner.req('POST', '/api/logout')).status).toBe(200);
    expect((await joinAs(owner, token, { memberId: ownerId })).status).toBe(201);
  });
});

describe('FR-017 a new PIN ends sign-in requests (IMP-348)', () => {
  it('FR-017: a request let in under the old PIN cannot be picked up after a new PIN', async () => {
    const { owner, token, saraId } = await circle();
    const tablet = new Phone('203.0.113.90');
    const r = await ask(tablet, token, saraId);
    expect(
      (await owner.req('POST', `/api/members/requests/${r.body.requestId}`, { letIn: true }))
        .status,
    ).toBe(200);
    expect((await owner.req('POST', '/api/circle/pin', { newPin: '135790' })).status).toBe(200);
    const late = await check(tablet, token, r.body.requestId);
    expect(late.status).not.toBe(201);
    expect((await tablet.req('GET', '/api/me')).status).toBe(401);
  });

  it('FR-017: a request still waiting when the PIN changes is gone from the admin’s list', async () => {
    const { owner, token, saraId } = await circle();
    const tablet = new Phone('203.0.113.91');
    const r = await ask(tablet, token, saraId);
    expect((await owner.req('GET', '/api/members/requests')).body).toHaveLength(1);
    expect((await owner.req('POST', '/api/circle/pin', { newPin: '135790' })).status).toBe(200);
    expect((await owner.req('GET', '/api/members/requests')).body).toEqual([]);
    const let_ = await owner.req('POST', `/api/members/requests/${r.body.requestId}`, {
      letIn: true,
    });
    expect(let_.body.error.code).toBe('request_gone');
    expect((await tablet.req('GET', '/api/me')).status).toBe(401);
  });
});
