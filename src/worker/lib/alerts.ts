// The reminder / escalation sweep (005), run every minute by the cron trigger.
import {
  HORIZON_MS,
  SNOOZE_MIN,
  RETRY_ATTEMPTS,
  RETRY_MS,
  alertText,
  decideAlert,
  kindOfKey,
  type AlertText,
} from '../../shared/alerts';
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
  /** FR-409: stages resent to channels that failed before. */
  retried: number;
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

const MINUTE = 60_000;
/** FR-411: how long after a late snooze ends the sweep still sends its "snooze over". */
const SNOOZE_GRACE_MS = 5 * MINUTE;

interface SentRow {
  item_id: string;
  scheduled_at: string;
  key: string;
  sent_at: string;
  attempts: number;
  pending: string | null;
}

export async function sweep(env: Env, t = now().getTime()): Promise<SweepResult> {
  const result: SweepResult = {
    open: 0,
    sent: 0,
    retried: 0,
    telegram: 0,
    push: 0,
    pushGone: 0,
    failures: 0,
  };
  const circle = await getCircle(env.DB);
  if (!circle) return result;
  const today = careDate(t, circle.time_zone);
  const all = [
    ...(await dosesFor(env.DB, circle, addDays(today, -1), t)),
    ...(await dosesFor(env.DB, circle, today, t)),
  ];
  // FR-411: a snooze taken late in the window keeps its dose in the sweep until "snooze over" goes.
  const since = new Date(t - HORIZON_MS - SNOOZE_MIN * MINUTE - SNOOZE_GRACE_MS).toISOString();
  const snoozes = await snoozesSince(env.DB, circle.id, since);
  const open = all.filter((d) => {
    const at = Date.parse(d.at);
    if (d.record || at > t) return false;
    if (t - at <= HORIZON_MS) return true;
    const z = snoozes.get(`${d.itemId}|${d.at}`);
    return z !== undefined && t <= Date.parse(z.until) + SNOOZE_GRACE_MS;
  });
  result.open = open.length;
  if (!open.length) return result;

  const { results: sentRows } = await env.DB.prepare(
    `SELECT item_id, scheduled_at, key, sent_at, attempts, pending
     FROM alert_sent WHERE scheduled_at >= ?`,
  )
    .bind(since)
    .all<SentRow>();
  const sent = new Map<string, Set<string>>();
  // FR-409: per dose, the stage that went out last, if its delivery still owes some channels.
  const latest = new Map<string, string>();
  const owed = new Map<string, SentRow>();
  for (const r of sentRows) {
    const k = `${r.item_id}|${r.scheduled_at}`;
    if (!sent.has(k)) sent.set(k, new Set());
    sent.get(k)!.add(r.key);
    const prev = latest.get(k);
    if (!prev || r.sent_at > prev) {
      latest.set(k, r.sent_at);
      owed.delete(k);
    }
    if (r.sent_at === latest.get(k) && r.pending) owed.set(k, r);
  }
  const ts = new Date(t).toISOString();

  for (const d of open) {
    const k = `${d.itemId}|${d.at}`;
    const snooze = snoozes.get(k);
    const decision = decideAlert(
      Date.parse(d.at),
      t,
      snooze ? Date.parse(snooze.until) : null,
      sent.get(k) ?? new Set(),
    );
    if (!decision) {
      const row = owed.get(k);
      const snoozed = snooze !== undefined && t < Date.parse(snooze.until);
      if (
        row &&
        !snoozed &&
        row.attempts < RETRY_ATTEMPTS &&
        t - Date.parse(row.sent_at) <= RETRY_MS
      )
        await retry(env, circle, d, row, snooze?.by, t, result);
      continue;
    }
    // Claim the alert first: a second sweep running at the same moment sends nothing.
    const claim = await env.DB.prepare(
      'INSERT OR IGNORE INTO alert_sent (item_id, scheduled_at, key, sent_at) VALUES (?, ?, ?, ?)',
    )
      .bind(d.itemId, d.at, decision.keys[0], ts)
      .run();
    if (!claim.meta.changes) continue;
    for (const key of decision.keys.slice(1)) {
      // Markers only: the delivery outcome lives on the claim row.
      await env.DB.prepare(
        `INSERT OR IGNORE INTO alert_sent (item_id, scheduled_at, key, sent_at, delivered_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
        .bind(d.itemId, d.at, key, ts, ts)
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
    const failed = await deliver(env, circle, d, text, t, result);
    await recordOutcome(env.DB, d, decision.keys[0]!, failed, ts);
  }
  console.log(JSON.stringify({ event: 'sweep', ...result }));
  return result;
}

/** FR-409: resend a stage to the channels its last attempt failed on. */
async function retry(
  env: Env,
  circle: CircleRow,
  d: Dose,
  row: SentRow,
  snoozedBy: string | undefined,
  t: number,
  result: SweepResult,
): Promise<void> {
  // Reclaim: of two sweeps running at once, only one moves attempts on.
  const claim = await env.DB.prepare(
    `UPDATE alert_sent SET attempts = attempts + 1
     WHERE item_id = ? AND scheduled_at = ? AND key = ? AND attempts = ? AND pending IS NOT NULL`,
  )
    .bind(row.item_id, row.scheduled_at, row.key, row.attempts)
    .run();
  if (!claim.meta.changes) return;
  result.retried++;
  let targets: string[] = [];
  try {
    targets = JSON.parse(row.pending!) as string[];
  } catch {
    // An unreadable list owes nothing.
  }
  // Same words as the first attempt: minutes late are counted from that attempt.
  const minutesLate = Math.floor((Date.parse(row.sent_at) - Date.parse(d.at)) / 60_000);
  const text = alertText(d, kindOfKey(row.key), minutesLate, circle.recipient_name, snoozedBy);
  const failed = await deliver(env, circle, d, text, t, result, undefined, false, new Set(targets));
  await recordOutcome(env.DB, d, row.key, failed, new Date(t).toISOString());
}

/** FR-410: what happened to this stage's delivery. */
async function recordOutcome(
  db: D1Database,
  d: Pick<Dose, 'itemId' | 'at'>,
  key: string,
  failed: DeliveryFailure[],
  ts: string,
): Promise<void> {
  if (!failed.length) {
    await db
      .prepare(
        `UPDATE alert_sent SET delivered_at = ?, pending = NULL, last_error = NULL
         WHERE item_id = ? AND scheduled_at = ? AND key = ?`,
      )
      .bind(ts, d.itemId, d.at, key)
      .run();
    return;
  }
  const error = failed.map((f) => `${f.target.split(':')[0]}: ${f.error}`).join('; ');
  await db
    .prepare(
      `UPDATE alert_sent SET pending = ?, last_error = ?
       WHERE item_id = ? AND scheduled_at = ? AND key = ?`,
    )
    .bind(
      JSON.stringify(failed.map((f) => f.target)),
      `${ts} ${error}`.slice(0, 300),
      d.itemId,
      d.at,
      key,
    )
    .run();
}

/** A channel a delivery did not reach: `telegram` or `push:<subscription id>`. */
export interface DeliveryFailure {
  target: string;
  error: string;
}

/**
 * Send one alert on every channel that is set up (006, 007), or only to `only` (FR-409 retry).
 * Returns the channels it failed on; a subscription the push service says is gone is not a failure.
 */
export async function deliver(
  env: Env,
  circle: CircleRow,
  d: Pick<Dose, 'itemId' | 'at'> | null,
  text: AlertText,
  t: number,
  result: SweepResult,
  onlyMember?: string,
  telegramOnly = false, // 006 FR-502: the connect test goes to the group, not every phone
  only?: ReadonlySet<string>,
): Promise<DeliveryFailure[]> {
  const failed: DeliveryFailure[] = [];
  const link = circle.app_url ? `\n${circle.app_url}/` : '';
  if (
    !onlyMember &&
    env.TELEGRAM_BOT_TOKEN &&
    circle.telegram_chat_id &&
    (!only || only.has('telegram'))
  ) {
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
      failed.push({ target: 'telegram', error: r.error });
      console.error(JSON.stringify({ event: 'telegram_failed', error: r.error }));
      await env.DB.prepare('UPDATE circle SET telegram_last_error = ? WHERE id = ?')
        .bind(`${new Date(t).toISOString()} ${r.error}`.slice(0, 300), circle.id)
        .run();
    }
  }

  if (telegramOnly) return failed;
  const vapid = vapidOf(env);
  if (!vapid) return failed;
  if (only && ![...only].some((x) => x.startsWith('push:'))) return failed;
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
    if (only && !only.has(`push:${s.id}`)) continue;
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
      failed.push({ target: `push:${s.id}`, error: 'push service error' });
    }
  }
  return failed;
}
