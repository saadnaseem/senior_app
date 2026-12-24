import { Hono } from 'hono';
import { nameKey, validateName } from '../../shared/names';
import { letInBody, patchMemberBody } from '../../shared/schemas';
import type { JoinRequest, Member } from '../../shared/types';
import { now, nowIso } from '../lib/clock';
import { REQUEST_MS } from '../lib/phone';
import { activeMember, activeMembers, isUniqueViolation } from '../lib/db';
import { dropUnlinked, googleOn } from '../lib/google';
import { AppError, readBody } from '../lib/http';
import {
  checkAdmin,
  endAllSessions,
  endSession,
  requireAdmin,
  requireSession,
  type AppEnv,
} from '../lib/session';

export const members = new Hono<AppEnv>();
members.use('*', requireSession);

/** SQL: an active admin other than the bound member exists in the bound circle (FR-040). */
const ANOTHER_ADMIN = `EXISTS (SELECT 1 FROM member o WHERE o.circle_id = ? AND o.id != ?
  AND o.is_admin = 1 AND o.removed_at IS NULL)`;

/**
 * 018 FR-1833: SQL: the row is not the last Google-linked admin. The first bound value is 1 where
 * Google sign-in is on; off, the rule does not apply (FR-1801).
 */
const NOT_LAST_LINKED = `(? = 0 OR is_admin = 0 OR user_id IS NULL
  OR EXISTS (SELECT 1 FROM member g WHERE g.circle_id = ? AND g.id != ? AND g.is_admin = 1
    AND g.user_id IS NOT NULL AND g.removed_at IS NULL))`;

/**
 * A conditional write changed nothing: either the member was no longer an admin or no longer
 * active (fine: someone else got there first), or they are the last admin.
 */
async function refuseIfLastAdmin(db: D1Database, circleId: string, id: string) {
  const m = await activeMember(db, circleId, id);
  if (m?.is_admin !== 1) return;
  const others = await db.prepare(`SELECT ${ANOTHER_ADMIN} AS n`).bind(circleId, id).first('n');
  throw new AppError(others ? 'last_google_admin' : 'last_admin');
}

// FR-013
members.get('/', async (c) => {
  const rows = await activeMembers(c.env.DB, c.get('circle').id);
  const body: Member[] = rows.map((m) => ({
    id: m.id,
    name: m.name,
    isAdmin: m.is_admin === 1,
    lastSeenAt: m.last_seen_at,
  }));
  return c.json(body);
});

// 001 FR-059 (IMP-001): phones waiting to sign in under an existing name. Admins only.
// 018 FR-1830: seeing who waits needs no Google; letting them in does.
members.get('/requests', async (c) => {
  if (c.get('member').is_admin !== 1) throw new AppError('not_admin');
  const since = new Date(now().getTime() - REQUEST_MS).toISOString();
  const { results } = await c.env.DB.prepare(
    `SELECT r.id, r.member_id, m.name, r.created_at, r.device FROM join_request r
       JOIN member m ON m.id = r.member_id
      WHERE m.circle_id = ? AND m.removed_at IS NULL AND r.decision IS NULL AND r.created_at > ?
      ORDER BY r.created_at`,
  )
    .bind(c.get('circle').id, since)
    .all<{
      id: string;
      member_id: string;
      name: string;
      created_at: string;
      device: string | null;
    }>();
  const body: JoinRequest[] = results.map((r) => ({
    id: r.id,
    memberId: r.member_id,
    memberName: r.name,
    createdAt: r.created_at,
    device: r.device,
  }));
  return c.json(body);
});

// FR-059: Let in records the phone for the member; the waiting phone signs in on its next check.
members.post('/requests/:id', requireAdmin, async (c) => {
  const { letIn } = await readBody(c, letInBody);
  const id = c.req.param('id');
  const ts = nowIso();
  const since = new Date(now().getTime() - REQUEST_MS).toISOString();
  const open = `id = ? AND decision IS NULL AND created_at > ? AND member_id IN
    (SELECT id FROM member WHERE circle_id = ? AND removed_at IS NULL)`;
  const [res] = await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE join_request SET decision = ?, decided_at = ? WHERE ${open}`).bind(
      letIn ? 'approved' : 'declined',
      ts,
      id,
      since,
      c.get('circle').id,
    ),
    c.env.DB.prepare(
      `INSERT OR IGNORE INTO member_phone (member_id, phone_hash, created_at)
       SELECT member_id, phone_hash, ? FROM join_request
        WHERE id = ? AND decision = 'approved' AND decided_at = ?`,
    ).bind(ts, id, ts),
  ]);
  if (!res?.meta.changes) throw new AppError('request_gone');
  return c.json({ ok: true });
});

// FR-014 (rename self), FR-019 (admin grant/revoke), FR-020, FR-021
members.patch('/:id', async (c) => {
  const me = c.get('member');
  const circle = c.get('circle');
  const body = await readBody(c, patchMemberBody);
  const target = await activeMember(c.env.DB, circle.id, c.req.param('id'));
  if (!target) throw new AppError('member_not_found');

  if (body.name !== undefined) {
    if (target.id !== me.id) throw new AppError('not_allowed');
    const v = validateName(body.name);
    if (!v.ok) throw new AppError('name_invalid', { reason: v.reason });
    try {
      await c.env.DB.prepare('UPDATE member SET name = ?, name_key = ? WHERE id = ?')
        .bind(v.name, nameKey(v.name), me.id)
        .run();
    } catch (err) {
      if (isUniqueViolation(err)) throw new AppError('name_taken');
      throw err;
    }
    return c.json({ ok: true });
  }

  await checkAdmin(c);
  if (body.isAdmin === true) {
    await c.env.DB.prepare('UPDATE member SET is_admin = 1 WHERE id = ? AND removed_at IS NULL')
      .bind(target.id)
      .run();
    return c.json({ ok: true });
  }
  // FR-020, FR-040: one statement, so two admins demoting each other can never leave none.
  const res = await c.env.DB.prepare(
    `UPDATE member SET is_admin = 0
     WHERE id = ? AND is_admin = 1 AND ${ANOTHER_ADMIN} AND ${NOT_LAST_LINKED}`,
  )
    .bind(target.id, circle.id, target.id, Number(googleOn(c.env)), circle.id, target.id)
    .run();
  if (!res.meta.changes) await refuseIfLastAdmin(c.env.DB, circle.id, target.id);
  return c.json({ ok: true });
});

// FR-037 (IMP-017): a member leaves the circle themself. The last-admin check is in the UPDATE,
// so two admins leaving at once cannot leave the circle with none (FR-020).
members.post('/leave', async (c) => {
  const me = c.get('member');
  const circle = c.get('circle');
  const res = await c.env.DB.prepare(
    `UPDATE member SET removed_at = ?, user_id = NULL
     WHERE id = ? AND circle_id = ? AND removed_at IS NULL
       AND (is_admin = 0 OR (SELECT COUNT(*) FROM member
            WHERE circle_id = ? AND is_admin = 1 AND removed_at IS NULL) > 1)
       AND ${NOT_LAST_LINKED}`,
  )
    .bind(nowIso(), me.id, circle.id, circle.id, Number(googleOn(c.env)), circle.id, me.id)
    .run();
  if (!res.meta.changes) {
    await refuseIfLastAdmin(c.env.DB, circle.id, me.id);
    throw new AppError('last_admin');
  }
  await endAllSessions(c.env.DB, me.id);
  await dropUnlinked(c.env.DB).run(); // 018: their Google account goes with them
  await endSession(c, c.get('sessionHash'));
  return c.json({ ok: true });
});

// FR-016, FR-020, FR-021
members.delete('/:id', requireAdmin, async (c) => {
  const circle = c.get('circle');
  const target = await activeMember(c.env.DB, circle.id, c.req.param('id'));
  if (!target) throw new AppError('member_not_found');
  // FR-020, FR-040: removing an admin only while another admin remains, in one statement.
  const res = await c.env.DB.prepare(
    `UPDATE member SET removed_at = ?, user_id = NULL
     WHERE id = ? AND removed_at IS NULL AND (is_admin = 0 OR ${ANOTHER_ADMIN})
       AND ${NOT_LAST_LINKED}`,
  )
    .bind(nowIso(), target.id, circle.id, target.id, Number(googleOn(c.env)), circle.id, target.id)
    .run();
  if (!res.meta.changes) await refuseIfLastAdmin(c.env.DB, circle.id, target.id);
  await endAllSessions(c.env.DB, target.id);
  await dropUnlinked(c.env.DB).run(); // 018: their Google account goes with them
  return c.json({ ok: true });
});
