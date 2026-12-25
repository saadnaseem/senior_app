import { urineAmountsOf } from '../../shared/measurements';
import { careDate } from '../../shared/tz';
import { Hono } from 'hono';
import { logoutBody } from '../../shared/schemas';
import type { Me } from '../../shared/types';
import { nowIso } from '../lib/clock';
import { googleState } from './google';
import { googleOn } from '../lib/google';
import { phoneHash, recordPhone } from '../lib/phone';
import { COMPANY } from '../lib/companion/prompt';
import { speechFor } from '../lib/speech';
import { endSession, requireSession, waitUntil, type AppEnv } from '../lib/session';

export const me = new Hono<AppEnv>();

me.get('/me', requireSession, async (c) => {
  const m = c.get('member');
  // 001 FR-061: a phone signed in before claim-once counts as one this member has used. After the
  // reply, off the screen's path.
  const phone = await phoneHash(c);
  waitUntil(
    c,
    recordPhone(c.env.DB, m.id, phone)
      .run()
      .catch((err: Error) =>
        console.error(JSON.stringify({ event: 'phone_record_failed', message: err.message })),
      ),
  );
  const circle = c.get('circle');
  const body: Me = {
    member: { id: m.id, name: m.name, isAdmin: m.is_admin === 1 },
    circle: {
      recipientName: circle.recipient_name,
      timeZone: circle.time_zone,
      startDate: careDate(circle.created_at, circle.time_zone),
      speech: { on: circle.speech_enabled === 1, company: speechFor(c.env)?.company ?? null },
      companion: {
        on: circle.companion_enabled === 1,
        company: c.env.GEMINI_API_KEY ? COMPANY : null,
      },
      urineAmounts: urineAmountsOf(circle.urine_amounts), // 004 FR-352
    },
    now: nowIso(),
    ...(c.env.OAUTH_KV ? { assistants: true as const } : {}), // 014 FR-1435
    ...(googleOn(c.env) ? { google: await googleState(c.env.DB, circle.id, m) } : {}), // 018
  };
  return c.json(body);
});

// FR-015: ends only this phone's session.
me.post('/logout', requireSession, async (c) => {
  // 007 FR-609: also drop the alert subscription this phone names, in case its own unsubscribe failed.
  const raw: unknown = await c.req.json().catch(() => null);
  const parsed = logoutBody.safeParse(raw);
  if (parsed.success && parsed.data.endpoint) {
    await c.env.DB.prepare('DELETE FROM push_subscription WHERE endpoint = ? AND member_id = ?')
      .bind(parsed.data.endpoint, c.get('member').id)
      .run();
  }
  await endSession(c, c.get('sessionHash'));
  return c.json({ ok: true });
});
