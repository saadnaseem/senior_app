import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { MIN, Phone, freezeClock, joinAs, letInAs, setupCircle } from './helpers';

async function circleWithAyesha() {
  const s = await setupCircle();
  const ayesha = new Phone('203.0.113.20');
  await joinAs(ayesha, s.token, { newName: 'Ayesha' });
  const ayeshaId = (await ayesha.req('GET', '/api/me')).body.member.id as string;
  return { ...s, ayesha, ayeshaId };
}

describe('CK-08 member list and rename', () => {
  it('FR-013: lists name, admin flag and last active time', async () => {
    const advance = freezeClock();
    const { owner } = await circleWithAyesha();
    advance(10 * MIN);
    const r = await owner.req('GET', '/api/members');
    expect(r.status).toBe(200);
    expect(r.body).toHaveLength(2);
    expect(r.body[0]).toMatchObject({ name: 'Omar', isAdmin: true });
    expect(r.body[1]).toMatchObject({
      name: 'Ayesha',
      isAdmin: false,
      lastSeenAt: '2026-12-06T12:00:00.000Z',
    });
  });

  it('FR-014: a member renames themself and the new name shows everywhere', async () => {
    const { owner, ayesha, ayeshaId } = await circleWithAyesha();
    expect(
      (await ayesha.req('PATCH', `/api/members/${ayeshaId}`, { name: 'Ayesha K' })).status,
    ).toBe(200);
    const list = await owner.req('GET', '/api/members');
    expect(list.body.find((m: { id: string }) => m.id === ayeshaId).name).toBe('Ayesha K');
  });

  it('FR-014: renaming to a taken name is refused', async () => {
    const { ayesha, ayeshaId } = await circleWithAyesha();
    const r = await ayesha.req('PATCH', `/api/members/${ayeshaId}`, { name: 'omar' });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('name_taken');
  });

  it('FR-014: nobody can rename someone else, admins included', async () => {
    const { owner, ayesha, ownerId, ayeshaId } = await circleWithAyesha();
    expect((await ayesha.req('PATCH', `/api/members/${ownerId}`, { name: 'X' })).status).toBe(403);
    expect((await owner.req('PATCH', `/api/members/${ayeshaId}`, { name: 'X' })).status).toBe(403);
  });
});

describe('CK-09 removal and admin rights', () => {
  it('FR-016: removing a member ends all their sessions, hides them from the join list, keeps others signed in', async () => {
    const { owner, token, ayesha, ayeshaId } = await circleWithAyesha();
    const ayeshaTablet = new Phone('203.0.113.21');
    expect((await letInAs(owner, ayeshaTablet, token, ayeshaId)).status).toBe(201);

    expect((await owner.req('DELETE', `/api/members/${ayeshaId}`)).status).toBe(200);
    expect((await ayesha.req('GET', '/api/me')).status).toBe(401);
    expect((await ayeshaTablet.req('GET', '/api/me')).status).toBe(401);
    expect((await owner.req('GET', '/api/me')).status).toBe(200);

    const pin = await new Phone('203.0.113.31').req('POST', '/api/invite/pin', {
      token: token,
      pin: '482915',
    });
    expect(pin.body.members.map((m: { name: string }) => m.name)).not.toContain('Ayesha');
  });

  it('FR-016: a removed member can rejoin with an unchanged link and PIN, as a new member', async () => {
    const { owner, token, ayesha, ayeshaId } = await circleWithAyesha();
    await owner.req('DELETE', `/api/members/${ayeshaId}`);
    const r = await joinAs(ayesha, token, { newName: 'Ayesha' });
    expect(r.status).toBe(201);
    expect((await ayesha.req('GET', '/api/me')).body.member.id).not.toBe(ayeshaId);
  });

  it('FR-021: non-admins cannot remove, promote, rotate the link or change the PIN', async () => {
    const { ayesha, ownerId } = await circleWithAyesha();
    for (const [method, path, body] of [
      ['DELETE', `/api/members/${ownerId}`, undefined],
      ['PATCH', `/api/members/${ownerId}`, { isAdmin: false }],
      ['POST', '/api/circle/invite/rotate', {}],
      ['POST', '/api/circle/pin', { newPin: '111111' }],
    ] as const) {
      const r = await ayesha.req(method, path, body);
      expect(r.status).toBe(403);
      expect(r.body.error.code).toBe('not_admin');
    }
  });

  it('FR-019: granting admin applies on the next request; revoking too', async () => {
    const { owner, ayesha, ayeshaId } = await circleWithAyesha();
    expect((await owner.req('PATCH', `/api/members/${ayeshaId}`, { isAdmin: true })).status).toBe(
      200,
    );
    expect((await ayesha.req('GET', '/api/me')).body.member.isAdmin).toBe(true);
    expect((await ayesha.req('POST', '/api/circle/invite/rotate', {})).status).toBe(200);
    await owner.req('PATCH', `/api/members/${ayeshaId}`, { isAdmin: false });
    expect((await ayesha.req('POST', '/api/circle/invite/rotate', {})).status).toBe(403);
  });

  it('FR-020: the last admin cannot be removed or demoted', async () => {
    const { owner, ownerId } = await circleWithAyesha();
    const del = await owner.req('DELETE', `/api/members/${ownerId}`);
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('last_admin');
    const demote = await owner.req('PATCH', `/api/members/${ownerId}`, { isAdmin: false });
    expect(demote.body.error.code).toBe('last_admin');
  });

  it('FR-020: an admin may remove themself when another admin exists', async () => {
    const { owner, ownerId, ayesha, ayeshaId } = await circleWithAyesha();
    await owner.req('PATCH', `/api/members/${ayeshaId}`, { isAdmin: true });
    expect((await owner.req('DELETE', `/api/members/${ownerId}`)).status).toBe(200);
    expect((await owner.req('GET', '/api/me')).status).toBe(401);
    expect((await ayesha.req('GET', '/api/me')).body.member.isAdmin).toBe(true);
  });

  it('FR-037: a member leaves the circle themself; every phone of theirs is signed out', async () => {
    const { owner, token, ayesha, ayeshaId } = await circleWithAyesha();
    const tablet = new Phone('203.0.113.22');
    expect((await letInAs(owner, tablet, token, ayeshaId)).status).toBe(201);
    const left = await ayesha.req('POST', '/api/members/leave');
    expect(left.status).toBe(200);
    expect(ayesha.cookies.has('cc_session')).toBe(false);
    expect((await ayesha.req('GET', '/api/me')).status).toBe(401);
    expect((await tablet.req('GET', '/api/me')).status).toBe(401);
    const list = await owner.req('GET', '/api/members');
    expect(list.body.map((m: { name: string }) => m.name)).toEqual(['Omar']);
    // Leaving twice is not possible: the phone is signed out.
    expect((await ayesha.req('POST', '/api/members/leave')).status).toBe(401);
  });

  it('FR-037: the last admin cannot leave; an admin can when another admin exists', async () => {
    const { owner, ayesha, ayeshaId } = await circleWithAyesha();
    const r = await owner.req('POST', '/api/members/leave');
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('last_admin');
    expect((await owner.req('GET', '/api/me')).status).toBe(200);
    await owner.req('PATCH', `/api/members/${ayeshaId}`, { isAdmin: true });
    expect((await owner.req('POST', '/api/members/leave')).status).toBe(200);
    expect((await owner.req('GET', '/api/me')).status).toBe(401);
    // Now Ayesha is the last admin.
    expect((await ayesha.req('POST', '/api/members/leave')).body.error.code).toBe('last_admin');
  });

  it('removing someone already removed says they are no longer in the circle', async () => {
    const { owner, ayeshaId } = await circleWithAyesha();
    await owner.req('DELETE', `/api/members/${ayeshaId}`);
    const r = await owner.req('DELETE', `/api/members/${ayeshaId}`);
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe('member_not_found');
  });
});

describe('FR-040 the last-admin check cannot be raced', () => {
  async function twoAdmins() {
    const s = await circleWithAyesha();
    const r = await s.owner.req('PATCH', `/api/members/${s.ayeshaId}`, { isAdmin: true });
    expect(r.status).toBe(200);
    return s;
  }
  const activeAdmins = async () =>
    (
      await env.DB.prepare(
        'SELECT COUNT(*) AS n FROM member WHERE is_admin = 1 AND removed_at IS NULL',
      ).first<{ n: number }>()
    )?.n;

  it('FR-040: two admins demoting each other at once: exactly one succeeds, the other gets last_admin', async () => {
    const { owner, ownerId, ayesha, ayeshaId } = await twoAdmins();
    const rs = await Promise.all([
      owner.req('PATCH', `/api/members/${ayeshaId}`, { isAdmin: false }),
      ayesha.req('PATCH', `/api/members/${ownerId}`, { isAdmin: false }),
    ]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(rs.find((r) => r.status === 409)!.body.error.code).toBe('last_admin');
    expect(await activeAdmins()).toBe(1);
  });

  it('FR-040: two admins removing each other at once: exactly one succeeds, the other gets last_admin', async () => {
    const { owner, ownerId, ayesha, ayeshaId } = await twoAdmins();
    const rs = await Promise.all([
      owner.req('DELETE', `/api/members/${ayeshaId}`),
      ayesha.req('DELETE', `/api/members/${ownerId}`),
    ]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(rs.find((r) => r.status === 409)!.body.error.code).toBe('last_admin');
    expect(await activeAdmins()).toBe(1);
  });

  it('FR-040: demoting a member who is not an admin changes nothing and is not refused', async () => {
    const { owner, ayeshaId } = await circleWithAyesha();
    const r = await owner.req('PATCH', `/api/members/${ayeshaId}`, { isAdmin: false });
    expect(r.status).toBe(200);
    expect(await activeAdmins()).toBe(1);
  });
});
