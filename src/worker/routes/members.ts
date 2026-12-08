import { Hono } from 'hono';
import { nameKey, validateName } from '../../shared/names';
import { patchMemberBody } from '../../shared/schemas';
import type { Member } from '../../shared/types';
import { nowIso } from '../lib/clock';
import { activeMember, activeMembers, adminCount, isUniqueViolation } from '../lib/db';
import { AppError, readBody } from '../lib/http';
import {
  endAllSessions,
  endSession,
  requireAdmin,
  requireSession,
  type AppEnv,
} from '../lib/session';

export const members = new Hono<AppEnv>();
members.use('*', requireSession);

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

  if (me.is_admin !== 1) throw new AppError('not_admin');
  const makeAdmin = body.isAdmin === true;
  if (!makeAdmin && target.is_admin === 1 && (await adminCount(c.env.DB, circle.id)) <= 1) {
    throw new AppError('last_admin');
  }
  await c.env.DB.prepare('UPDATE member SET is_admin = ? WHERE id = ?')
    .bind(makeAdmin ? 1 : 0, target.id)
    .run();
  return c.json({ ok: true });
});

// FR-037 (IMP-017): a member leaves the circle themself. The last-admin check is in the UPDATE,
// so two admins leaving at once cannot leave the circle with none (FR-020).
members.post('/leave', async (c) => {
  const me = c.get('member');
  const circle = c.get('circle');
  const res = await c.env.DB.prepare(
    `UPDATE member SET removed_at = ?
     WHERE id = ? AND circle_id = ? AND removed_at IS NULL
       AND (is_admin = 0 OR (SELECT COUNT(*) FROM member
            WHERE circle_id = ? AND is_admin = 1 AND removed_at IS NULL) > 1)`,
  )
    .bind(nowIso(), me.id, circle.id, circle.id)
    .run();
  if (!res.meta.changes) throw new AppError('last_admin');
  await endAllSessions(c.env.DB, me.id);
  await endSession(c, c.get('sessionHash'));
  return c.json({ ok: true });
});

// FR-016, FR-020, FR-021
members.delete('/:id', requireAdmin, async (c) => {
  const circle = c.get('circle');
  const target = await activeMember(c.env.DB, circle.id, c.req.param('id'));
  if (!target) throw new AppError('member_not_found');
  if (target.is_admin === 1 && (await adminCount(c.env.DB, circle.id)) <= 1) {
    throw new AppError('last_admin');
  }
  await c.env.DB.prepare('UPDATE member SET removed_at = ? WHERE id = ?')
    .bind(nowIso(), target.id)
    .run();
  await endAllSessions(c.env.DB, target.id);
  return c.json({ ok: true });
});
