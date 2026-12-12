import { Hono } from 'hono';
import { newPinBody } from '../../shared/schemas';
import { hashPin, newSalt, randomToken } from '../lib/crypto';
import { inviteUrl, readBody } from '../lib/http';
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

// FR-017: new PIN for future joins; sessions are untouched.
circle.post('/pin', requireAdmin, async (c) => {
  const { newPin } = await readBody(c, newPinBody);
  const salt = newSalt();
  await c.env.DB.prepare('UPDATE circle SET pin_hash = ?, pin_salt = ? WHERE id = ?')
    .bind(await hashPin(newPin, salt), salt, c.get('circle').id)
    .run();
  await clearCircleCounters(c.env.DB, c.get('circle').id); // FR-068
  return c.json({ ok: true });
});
