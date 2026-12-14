import { Hono } from 'hono';
import { SNOOZE_MIN } from '../../shared/alerts';
import {
  doseRefBody,
  pushSubBody,
  pushUnsubBody,
  telegramBody,
  bpLimitBody,
  summaryBody,
} from '../../shared/schemas';
import type { AlertSettings } from '../../shared/types';
import { now, nowIso } from '../lib/clock';
import { deliver, vapidOf, type SweepResult } from '../lib/alerts';
import { getCircle } from '../lib/db';
import { AppError, readBody } from '../lib/http';
import { notify } from '../lib/hub';
import { requireAdmin, requireSession, type AppEnv } from '../lib/session';
import { recentGroups } from '../lib/telegram';
import { findDose } from '../lib/today';

export const alerts = new Hono<AppEnv>();
alerts.use('*', requireSession);

const blank = (): SweepResult => ({
  open: 0,
  sent: 0,
  retried: 0,
  telegram: 0,
  push: 0,
  pushGone: 0,
  failures: 0,
});

/** Links in alerts need the app's address; the cron has no request to read it from. */
async function rememberOrigin(
  c: { req: { url: string }; env: AppEnv['Bindings'] },
  circleId: string,
) {
  await c.env.DB.prepare('UPDATE circle SET app_url = ? WHERE id = ?')
    .bind(new URL(c.req.url).origin, circleId)
    .run();
}

// FR-406: snooze a ringing dose for everyone, 10 minutes.
alerts.post('/snooze', async (c) => {
  const circle = c.get('circle');
  const body = await readBody(c, doseRefBody);
  const t = now().getTime();
  const { dose } = await findDose(c.env.DB, circle, body.itemId, body.at, t);
  if (dose.record) throw new AppError('dose_closed');
  if (Date.parse(dose.at) > t) throw new AppError('not_ringing');
  const until = new Date(t + SNOOZE_MIN * 60_000).toISOString();
  await c.env.DB.prepare(
    `INSERT INTO dose_snooze (id, circle_id, item_id, scheduled_at, until, snoozed_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(crypto.randomUUID(), circle.id, dose.itemId, dose.at, until, c.get('member').id, nowIso())
    .run();
  notify(c, circle.id);
  return c.json({ until, by: c.get('member').name });
});

// FR-407: End stops this dose's alarm on my phones only; the dose stays open for everyone.
alerts.post('/end', async (c) => {
  const circle = c.get('circle');
  const body = await readBody(c, doseRefBody);
  const { dose } = await findDose(c.env.DB, circle, body.itemId, body.at, now().getTime());
  await c.env.DB.prepare(
    'INSERT OR IGNORE INTO alert_mute (member_id, item_id, scheduled_at, created_at) VALUES (?, ?, ?, ?)',
  )
    .bind(c.get('member').id, dose.itemId, dose.at, nowIso())
    .run();
  return c.json({ ok: true });
});

alerts.get('/settings', async (c) => {
  const circle = c.get('circle');
  const vapid = vapidOf(c.env);
  const subs = await c.env.DB.prepare(
    'SELECT COUNT(*) AS n FROM push_subscription WHERE member_id = ?',
  )
    .bind(c.get('member').id)
    .first<{ n: number }>();
  // 007 FR-612: how many phones and people in the circle would get an alert. FR-616 (IMP-161):
  // and who they are, by name.
  const { results: byPerson } = await c.env.DB.prepare(
    `SELECT m.name, COUNT(*) AS phones FROM push_subscription p
     JOIN member m ON m.id = p.member_id AND m.removed_at IS NULL WHERE m.circle_id = ?
     GROUP BY m.id ORDER BY m.name COLLATE NOCASE`,
  )
    .bind(circle.id)
    .all<{ name: string; phones: number }>();
  const all = {
    phones: byPerson.reduce((n, p) => n + p.phones, 0),
    people: byPerson.length,
  };
  const body: AlertSettings = {
    telegram: {
      botReady: Boolean(c.env.TELEGRAM_BOT_TOKEN),
      chatTitle: circle.telegram_chat_title,
      lastError: circle.telegram_last_error,
    },
    push: { publicKey: vapid?.publicKey ?? null, myDevices: subs?.n ?? 0 },
    coverage: {
      phones: vapid ? all.phones : 0,
      people: vapid ? all.people : 0,
      who: vapid ? byPerson.map((p) => ({ name: p.name, phones: p.phones })) : [],
      telegram: Boolean(c.env.TELEGRAM_BOT_TOKEN && circle.telegram_chat_id),
    },
    bpLimit: { systolic: circle.bp_alert_systolic, diastolic: circle.bp_alert_diastolic },
    summaryHour: circle.summary_hour,
  };
  return c.json(body);
});

// 006 FR-508 (D-030): an admin turns the evening summary on or off and picks its hour.
alerts.post('/summary', requireAdmin, async (c) => {
  const circle = c.get('circle');
  const body = await readBody(c, summaryBody);
  await c.env.DB.prepare('UPDATE circle SET summary_hour = ? WHERE id = ?')
    .bind(body.hour, circle.id)
    .run();
  return c.json({ summaryHour: body.hour });
});

// 004 FR-340 (D-026): an admin sets the family's BP alert limit, or turns it off (both null).
alerts.post('/bp-limit', requireAdmin, async (c) => {
  const circle = c.get('circle');
  const body = await readBody(c, bpLimitBody);
  await c.env.DB.prepare(
    'UPDATE circle SET bp_alert_systolic = ?, bp_alert_diastolic = ? WHERE id = ?',
  )
    .bind(body.systolic, body.diastolic, circle.id)
    .run();
  await rememberOrigin(c, circle.id);
  return c.json(body);
});

// FR-501: groups the bot has seen, so an admin can pick the family group.
alerts.get('/telegram/groups', requireAdmin, async (c) => {
  if (!c.env.TELEGRAM_BOT_TOKEN) throw new AppError('telegram_not_ready');
  return c.json(await recentGroups(c.env.TELEGRAM_BOT_TOKEN));
});

// FR-502: connect the group and send a test message.
alerts.post('/telegram', requireAdmin, async (c) => {
  if (!c.env.TELEGRAM_BOT_TOKEN) throw new AppError('telegram_not_ready');
  const circle = c.get('circle');
  const body = await readBody(c, telegramBody);
  await c.env.DB.prepare(
    'UPDATE circle SET telegram_chat_id = ?, telegram_chat_title = ?, telegram_last_error = NULL WHERE id = ?',
  )
    .bind(body.chatId, body.chatTitle, circle.id)
    .run();
  await rememberOrigin(c, circle.id);
  const fresh = (await getCircle(c.env.DB))!;
  const r = blank();
  await deliver(
    c.env,
    fresh,
    null,
    {
      title: 'Test',
      body: `seniorApp is connected. Alerts about ${circle.recipient_name}'s doses will come here.`,
      urgent: false,
    },
    now().getTime(),
    { ...r },
    undefined,
    true,
  );
  const after = (await getCircle(c.env.DB))!;
  return c.json({ ok: !after.telegram_last_error, error: after.telegram_last_error });
});

alerts.delete('/telegram', requireAdmin, async (c) => {
  await c.env.DB.prepare(
    'UPDATE circle SET telegram_chat_id = NULL, telegram_chat_title = NULL, telegram_last_error = NULL WHERE id = ?',
  )
    .bind(c.get('circle').id)
    .run();
  return c.json({ ok: true });
});

// FR-601: this phone's push subscription.
alerts.post('/push/subscribe', async (c) => {
  const body = await readBody(c, pushSubBody);
  const me = c.get('member');
  await c.env.DB.prepare(
    `INSERT INTO push_subscription (id, member_id, endpoint, p256dh, auth, created_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (endpoint) DO UPDATE SET member_id = excluded.member_id,
       p256dh = excluded.p256dh, auth = excluded.auth`,
  )
    .bind(crypto.randomUUID(), me.id, body.endpoint, body.keys.p256dh, body.keys.auth, nowIso())
    .run();
  await rememberOrigin(c, c.get('circle').id);
  return c.json({ ok: true }, 201);
});

alerts.post('/push/unsubscribe', async (c) => {
  const body = await readBody(c, pushUnsubBody);
  await c.env.DB.prepare('DELETE FROM push_subscription WHERE endpoint = ? AND member_id = ?')
    .bind(body.endpoint, c.get('member').id)
    .run();
  return c.json({ ok: true });
});

// 007 FR-612: an admin's test alert to everyone: every phone and the Telegram group.
alerts.post('/test-all', requireAdmin, async (c) => {
  const circle = c.get('circle');
  const r = blank();
  const failed = await deliver(
    c.env,
    circle,
    null,
    {
      title: 'Test alert',
      body: `Test from ${c.get('member').name}: this is how alerts about ${circle.recipient_name}'s doses arrive.`,
      urgent: false,
    },
    now().getTime(),
    r,
  );
  return c.json({ phones: r.push, telegram: r.telegram, failed: failed.length });
});

// FR-603: test alert to my own phones.
alerts.post('/push/test', async (c) => {
  if (!vapidOf(c.env)) throw new AppError('push_not_ready');
  const r = blank();
  await deliver(
    c.env,
    c.get('circle'),
    null,
    { title: 'Test alert', body: 'Alerts are on for this phone.', urgent: false },
    now().getTime(),
    r,
    c.get('member').id,
  );
  return c.json({ sent: r.push, failed: r.failures });
});
