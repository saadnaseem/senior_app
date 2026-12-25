import { Hono } from 'hono';
import { urineAmountsOf } from '../../shared/measurements';
import {
  companionSwitchBody,
  newPinBody,
  speechSwitchBody,
  urineAmountsBody,
} from '../../shared/schemas';
import { nowIso } from '../lib/clock';
import { tellTalks } from '../lib/companion/help';
import { hashPin, newSalt, randomToken } from '../lib/crypto';
import { inviteUrl, readBody } from '../lib/http';
import { notify } from '../lib/hub';
import { clearCircleCounters } from '../lib/lockout';
import { requireAdmin, requireSession, type AppEnv } from '../lib/session';

export const circle = new Hono<AppEnv>();
circle.use('*', requireSession);

// FR-022: any member can see and share the link.
circle.get('/invite', (c) => c.json({ inviteUrl: inviteUrl(c, c.get('circle').invite_token) }));

// FR-018: the old link stops working at once; sessions are untouched.
circle.post('/invite/rotate', requireAdmin, async (c) => {
  const token = randomToken(24);
  await c.env.DB.prepare('UPDATE circle SET invite_token = ? WHERE id = ?')
    .bind(token, c.get('circle').id)
    .run();
  await clearCircleCounters(c.env.DB, c.get('circle').id); // FR-068
  return c.json({ inviteUrl: inviteUrl(c, token) });
});

// 017 FR-1701
circle.post('/speech', requireAdmin, async (c) => {
  const { on } = await readBody(c, speechSwitchBody);
  await c.env.DB.prepare('UPDATE circle SET speech_enabled = ? WHERE id = ?')
    .bind(on ? 1 : 0, c.get('circle').id)
    .run();
  return c.json({ on });
});

// 004 FR-352 (IMP-302): an admin sets the four quick amounts of the urine sheet, for everyone.
// The change is one line in All activity; saving the same amounts again writes nothing.
circle.post('/urine-amounts', requireAdmin, async (c) => {
  const { amounts } = await readBody(c, urineAmountsBody);
  const row = c.get('circle');
  const db = c.env.DB;
  const now = JSON.stringify(amounts);
  if (JSON.stringify(urineAmountsOf(row.urine_amounts)) !== now) {
    await db.batch([
      db.prepare('UPDATE circle SET urine_amounts = ? WHERE id = ?').bind(now, row.id),
      db
        .prepare(
          `INSERT INTO circle_setting_change (id, circle_id, setting, was, now, changed_by, changed_at)
           VALUES (?, ?, 'urine_amounts', ?, ?, ?, ?)`,
        )
        .bind(crypto.randomUUID(), row.id, row.urine_amounts, now, c.get('member').id, nowIso()),
    ]);
    notify(c, row.id); // open urine sheets get the new amounts
  }
  return c.json({ amounts });
});

// 019 FR-1901: off ends any conversation at once.
circle.post('/companion', requireAdmin, async (c) => {
  const body = await readBody(c, companionSwitchBody);
  const id = c.get('circle').id;
  if (body.on)
    await c.env.DB.prepare(
      'UPDATE circle SET companion_enabled = 1, emergency_number = ? WHERE id = ?',
    )
      .bind(body.number, id)
      .run();
  else {
    await c.env.DB.prepare('UPDATE circle SET companion_enabled = 0 WHERE id = ?').bind(id).run();
    await tellTalks(c.env, id, { stop: true });
  }
  return c.json({ on: body.on });
});

// FR-017 (D-044): a new PIN signs out every phone but the one it was set on, and drops their alerts
// (007 FR-609). One batch, so the PIN never changes without it.
circle.post('/pin', requireAdmin, async (c) => {
  const { newPin, endpoint } = await readBody(c, newPinBody);
  const salt = newSalt();
  const db = c.env.DB;
  const { id } = c.get('circle');
  await db.batch([
    db
      .prepare('UPDATE circle SET pin_hash = ?, pin_salt = ? WHERE id = ?')
      .bind(await hashPin(newPin, salt), salt, id),
    db
      .prepare(
        `UPDATE session SET revoked_at = ? WHERE revoked_at IS NULL AND id_hash != ?
           AND member_id IN (SELECT id FROM member WHERE circle_id = ?)`,
      )
      .bind(nowIso(), c.get('sessionHash'), id),
    db
      .prepare(
        `DELETE FROM push_subscription WHERE NOT (member_id = ? AND endpoint = ?)
           AND member_id IN (SELECT id FROM member WHERE circle_id = ?)`,
      )
      .bind(c.get('member').id, endpoint ?? '', id),
    // IMP-348: a sign-in request made with the old PIN ends too, waiting or already let in.
    db
      .prepare(
        'DELETE FROM join_request WHERE member_id IN (SELECT id FROM member WHERE circle_id = ?)',
      )
      .bind(id),
  ]);
  await clearCircleCounters(db, id); // FR-068
  notify(c, id); // open screens refetch, and find they are signed out
  return c.json({ ok: true });
});
