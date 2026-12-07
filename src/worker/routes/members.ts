import { Hono } from 'hono';
import { nameKey, validateName } from '../../shared/names';
import { patchMemberBody } from '../../shared/schemas';
import type { Member } from '../../shared/types';
import { nowIso } from '../lib/clock';
import { activeMember, activeMembers, adminCount, isUniqueViolation } from '../lib/db';
import { AppError, readBody } from '../lib/http';
import { endAllSessions, requireAdmin, requireSession, type AppEnv } from '../lib/session';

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
