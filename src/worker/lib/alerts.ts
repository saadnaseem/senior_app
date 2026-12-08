// The reminder / escalation sweep (005), run every minute by the cron trigger.
import { HORIZON_MS, alertText, decideAlert, type AlertText } from '../../shared/alerts';
import type { Dose } from '../../shared/today';
import { addDays, careDate } from '../../shared/tz';
import type { Env } from '../env';
import { now } from './clock';
import { getCircle, type CircleRow } from './db';
import { sendTelegram } from './telegram';
import { dosesFor } from './today';
import { sendPush, type Vapid } from './webpush';

export function vapidOf(env: Env): Vapid | null {
  return env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY
    ? {
        publicKey: env.VAPID_PUBLIC_KEY,
        privateKey: env.VAPID_PRIVATE_KEY,
        subject: env.VAPID_SUBJECT || 'mailto:care-chart@example.invalid',
      }
    : null;
}

export interface SweepResult {
  open: number;
  sent: number;
  telegram: number;
  push: number;
  pushGone: number;
  failures: number;
}

/** Latest snooze per dose, keyed "itemId|scheduledAt". */
export async function snoozesSince(db: D1Database, circleId: string, sinceIso: string) {
  const { results } = await db
    .prepare(
      `SELECT s.item_id, s.scheduled_at, s.until, m.name FROM dose_snooze s
       JOIN member m ON m.id = s.snoozed_by
       WHERE s.circle_id = ? AND s.scheduled_at >= ? ORDER BY s.created_at, s.rowid`,
    )
    .bind(circleId, sinceIso)
    .all<{ item_id: string; scheduled_at: string; until: string; name: string }>();
  const out = new Map<string, { until: string; by: string }>();
  for (const r of results)
    out.set(`${r.item_id}|${r.scheduled_at}`, { until: r.until, by: r.name });
  return out;
}

export async function sweep(env: Env, t = now().getTime()): Promise<SweepResult> {
  const result: SweepResult = { open: 0, sent: 0, telegram: 0, push: 0, pushGone: 0, failures: 0 };
  const circle = await getCircle(env.DB);
  if (!circle) return result;
  const today = careDate(t, circle.time_zone);
  const all = [
    ...(await dosesFor(env.DB, circle, addDays(today, -1), t)),
    ...(await dosesFor(env.DB, circle, today, t)),
  ];
  const open = all.filter((d) => {
    const at = Date.parse(d.at);
    return !d.record && at <= t && t - at <= HORIZON_MS;
  });
  result.open = open.length;
  if (!open.length) return result;

  const since = new Date(t - HORIZON_MS).toISOString();
  const { results: sentRows } = await env.DB.prepare(
    'SELECT item_id, scheduled_at, key FROM alert_sent WHERE scheduled_at >= ?',
  )
    .bind(since)
    .all<{ item_id: string; scheduled_at: string; key: string }>();
  const sent = new Map<string, Set<string>>();
  for (const r of sentRows) {
    const k = `${r.item_id}|${r.scheduled_at}`;
    if (!sent.has(k)) sent.set(k, new Set());
    sent.get(k)!.add(r.key);
  }
  const snoozes = await snoozesSince(env.DB, circle.id, since);

  for (const d of open) {
    const k = `${d.itemId}|${d.at}`;
    const snooze = snoozes.get(k);
    const decision = decideAlert(
      Date.parse(d.at),
      t,
      snooze ? Date.parse(snooze.until) : null,
      sent.get(k) ?? new Set(),
    );
    if (!decision) continue;
    // Claim the alert first: a second sweep running at the same moment sends nothing.
    const ts = new Date(t).toISOString();
    const claim = await env.DB.prepare(
      'INSERT OR IGNORE INTO alert_sent (item_id, scheduled_at, key, sent_at) VALUES (?, ?, ?, ?)',
    )
      .bind(d.itemId, d.at, decision.keys[0], ts)
      .run();
    if (!claim.meta.changes) continue;
    for (const key of decision.keys.slice(1)) {
      await env.DB.prepare(
        'INSERT OR IGNORE INTO alert_sent (item_id, scheduled_at, key, sent_at) VALUES (?, ?, ?, ?)',
      )
        .bind(d.itemId, d.at, key, ts)
        .run();
    }
    result.sent++;
    const text = alertText(
      d,
      decision.kind,
      decision.minutesLate,
      circle.recipient_name,
      snooze?.by,
    );
    await deliver(env, circle, d, text, t, result);
  }
  console.log(JSON.stringify({ event: 'sweep', ...result }));
  return result;
}

/** Send one alert on every channel that is set up (006, 007). */
export async function deliver(
  env: Env,
  circle: CircleRow,
  d: Pick<Dose, 'itemId' | 'at'> | null,
  text: AlertText,
  t: number,
  result: SweepResult,
  onlyMember?: string,
  telegramOnly = false, // 006 FR-502: the connect test goes to the group, not every phone
): Promise<void> {
  const link = circle.app_url ? `\n${circle.app_url}/` : '';
  if (!onlyMember && env.TELEGRAM_BOT_TOKEN && circle.telegram_chat_id) {
    const r = await sendTelegram(
      env.TELEGRAM_BOT_TOKEN,
      circle.telegram_chat_id,
      `${text.body}${link}`,
    );
    if (r.ok) {
      result.telegram++;
      if (circle.telegram_last_error) {
        await env.DB.prepare('UPDATE circle SET telegram_last_error = NULL WHERE id = ?')
          .bind(circle.id)
          .run();
      }
    } else {
      result.failures++;
      console.error(JSON.stringify({ event: 'telegram_failed', error: r.error }));
      await env.DB.prepare('UPDATE circle SET telegram_last_error = ? WHERE id = ?')
        .bind(`${new Date(t).toISOString()} ${r.error}`.slice(0, 300), circle.id)
        .run();
    }
  }

  if (telegramOnly) return;
  const vapid = vapidOf(env);
  if (!vapid) return;
  const { results: subs } = await env.DB.prepare(
    `SELECT p.id, p.endpoint, p.p256dh, p.auth FROM push_subscription p
     JOIN member m ON m.id = p.member_id AND m.removed_at IS NULL
     WHERE m.circle_id = ? ${onlyMember ? 'AND m.id = ?' : ''}
       AND NOT EXISTS (SELECT 1 FROM alert_mute a WHERE a.member_id = m.id AND a.item_id = ? AND a.scheduled_at = ?)`,
  )
    .bind(...[circle.id, ...(onlyMember ? [onlyMember] : []), d?.itemId ?? '', d?.at ?? ''])
    .all<{ id: string; endpoint: string; p256dh: string; auth: string }>();
  const payload = {
    title: text.title,
    body: text.body,
    urgent: text.urgent,
    tag: d ? `${d.itemId}|${d.at}` : 'test',
    dose: d ? { itemId: d.itemId, at: d.at } : null,
    url: '/',
  };
  for (const s of subs) {
    const r = await sendPush(s, payload, vapid, t, text.urgent);
    if (r === 'ok') {
      result.push++;
      await env.DB.prepare('UPDATE push_subscription SET last_ok_at = ? WHERE id = ?')
        .bind(new Date(t).toISOString(), s.id)
        .run();
    } else if (r === 'gone') {
      result.pushGone++;
      await env.DB.prepare('DELETE FROM push_subscription WHERE id = ?').bind(s.id).run();
    } else {
      result.failures++;
    }
  }
}
