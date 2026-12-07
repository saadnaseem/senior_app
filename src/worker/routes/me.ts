import { careDate } from '../../shared/tz';
import { Hono } from 'hono';
import type { Me } from '../../shared/types';
import { endSession, requireSession, type AppEnv } from '../lib/session';

export const me = new Hono<AppEnv>();

me.get('/me', requireSession, (c) => {
  const m = c.get('member');
  const circle = c.get('circle');
  const body: Me = {
    member: { id: m.id, name: m.name, isAdmin: m.is_admin === 1 },
    circle: {
      recipientName: circle.recipient_name,
      timeZone: circle.time_zone,
      startDate: careDate(circle.created_at, circle.time_zone),
    },
  };
  return c.json(body);
});

// FR-015: ends only this phone's session.
me.post('/logout', requireSession, async (c) => {
  await endSession(c, c.get('sessionHash'));
  return c.json({ ok: true });
});
