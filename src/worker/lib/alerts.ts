// The reminder / escalation sweep (005), run every minute by the cron trigger.
import {
  HORIZON_MS,
  SNOOZE_MIN,
  RETRY_ATTEMPTS,
  RETRY_MS,
  alertText,
  decideAlert,
  groupText,
  kindOfKey,
  type AlertDecision,
  type AlertText,
} from '../../shared/alerts';
import { bpLimitText, overBpLimit } from '../../shared/measurements';
import type { Dose } from '../../shared/today';
import { addDays, careDate, formatHHMM, utcToLocal } from '../../shared/tz';
import type { Env } from '../env';
import { now } from './clock';
import { getCircle, type CircleRow } from './db';
import { repeatHelp } from './companion/help';
import { TELEGRAM_TRIES, sendTelegram } from './telegram';
import { dosesFor, loadItems } from './today';
import { sendPush, type SignedOrigins, type Vapid } from './webpush';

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

const noResult = (): SweepResult => ({
  open: 0,
  sent: 0,
  retried: 0,
  telegram: 0,
  push: 0,
  pushGone: 0,
  failures: 0,
});

/**
 * Latest snooze per dose, keyed "itemId|scheduledAt", of those that end after `sinceIso`. By when
 * they end, not by the dose's time: a dose can be snoozed however late it is (FR-411). The daily
 * prune bounds the rows read (NFR-404, NFR-405).
 */
export async function snoozesSince(db: D1Database, circleId: string, sinceIso: string) {
  const { results } = await db
    .prepare(
      `SELECT s.item_id, s.scheduled_at, s.until, m.name FROM dose_snooze s
       JOIN member m ON m.id = s.snoozed_by
       WHERE s.circle_id = ? AND s.until >= ? ORDER BY s.created_at, s.rowid`,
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
/** FR-409 (IMP-237): a claim with no outcome after this long belongs to a sweep that died. */
const STUCK_MS = 90_000;
/** NFR-406: the free plan allows 50 outbound calls a run; the evening summary may need 3. */
const MAX_CALLS = 45;

/** What a claimed stage still owes: every channel, until its outcome is written. */
const ALL = 'all';
const ALL_PENDING = JSON.stringify([ALL]);

/** FR-404 (IMP-248): checked by the claim itself, so a dose marked a moment ago is left alone. */
const unmarked = (item: string, at: string) =>
  `NOT EXISTS (SELECT 1 FROM dose_record r
     WHERE r.item_id = ${item} AND r.scheduled_at = ${at} AND r.undone_at IS NULL)`;

interface SentRow {
  item_id: string;
  scheduled_at: string;
  key: string;
  sent_at: string;
  attempts: number;
  pending: string | null;
}

/** An open dose with what the sweep knows about its snooze. */
interface OpenDose {
  d: Dose;
  snoozedBy?: string;
}

/** The channels a stage still owes, if it is time to try them again (FR-409), else null. */
function owedNow(row: SentRow, t: number): ReadonlySet<string> | null {
  const age = t - Date.parse(row.sent_at);
  if (!row.pending || row.attempts >= RETRY_ATTEMPTS || age > RETRY_MS) return null;
  let targets: string[] = [];
  try {
    targets = JSON.parse(row.pending) as string[];
  } catch {
    // An unreadable list owes nothing.
  }
  if (targets.includes(ALL) && age < STUCK_MS) return null; // its sweep may still be sending
  return new Set(targets);
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

export async function sweep(env: Env, t = now().getTime()): Promise<SweepResult> {
  const circle = await getCircle(env.DB);
  if (!circle) return noResult();
  const c = courier(env, circle, t);
  const { result } = c;
  // 019 FR-1933: a call for help goes before any reminder, and never stops the sweep.
  await repeatHelp(c).catch((err: Error) =>
    console.error(JSON.stringify({ event: 'help_repeat_failed', message: err.message })),
  );
  const today = careDate(t, circle.time_zone);
  const since = new Date(t - HORIZON_MS - SNOOZE_MIN * MINUTE - SNOOZE_GRACE_MS).toISOString();
  // One round of queries, the items loaded once for both days.
  const items = loadItems(env.DB, circle.id);
  const days = [addDays(today, -1), today];
  const snoozing = snoozesSince(env.DB, circle.id, since);
  const ringing = (z: { until: string }) => t <= Date.parse(z.until) + SNOOZE_GRACE_MS;
  // FR-411: the day of a snoozed dose older than yesterday, read only while there is one.
  const older = async () => {
    const dates = new Set<string>();
    for (const [k, z] of await snoozing)
      if (ringing(z)) dates.add(careDate(Date.parse(k.split('|')[1]!), circle.time_zone));
    const more = [...dates].filter((d) => !days.includes(d));
    return (await Promise.all(more.map((d) => dosesFor(env.DB, circle, d, t, items)))).flat();
  };
  const [snoozes, { results: sentRows }, ...doses] = await Promise.all([
    snoozing,
    // What went out for the doses of the window, and for any snoozed dose: none is sent twice.
    env.DB.prepare(
      `SELECT item_id, scheduled_at, key, sent_at, attempts, pending
       FROM alert_sent WHERE scheduled_at >= ?1
       UNION ALL
       SELECT item_id, scheduled_at, key, sent_at, attempts, pending
       FROM alert_sent WHERE scheduled_at < ?1 AND (item_id, scheduled_at) IN (
         SELECT item_id, scheduled_at FROM dose_snooze WHERE circle_id = ?2 AND until >= ?1)`,
    )
      .bind(since, circle.id)
      .all<SentRow>(),
    ...days.map((d) => dosesFor(env.DB, circle, d, t, items)),
    older(),
  ]);
  const open = doses.flat().filter((d) => {
    const at = Date.parse(d.at);
    if (d.record || at > t) return false;
    if (t - at <= HORIZON_MS) return true;
    const z = snoozes.get(`${d.itemId}|${d.at}`);
    return z !== undefined && ringing(z);
  });
  result.open = open.length;

  const sent = new Map<string, Set<string>>();
  // FR-409: per dose, the stage that went out last, if its delivery still owes some channels.
  const latest = new Map<string, string>();
  const owed = new Map<string, SentRow>();
  const bpOwed: SentRow[] = [];
  for (const r of sentRows) {
    if (r.key === BP_KEY) {
      bpOwed.push(r);
      continue;
    }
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

  // FR-412: doses that share a time and reach the same stage now go out as one alert; the same
  // doses are retried as one too (IMP-246).
  const groups = new Map<string, (OpenDose & { decision: AlertDecision })[]>();
  const retries = new Map<string, (OpenDose & { row: SentRow })[]>();
  for (const d of open) {
    const k = `${d.itemId}|${d.at}`;
    const snooze = snoozes.get(k);
    const decision = decideAlert(
      Date.parse(d.at),
      t,
      snooze ? Date.parse(snooze.until) : null,
      sent.get(k) ?? new Set(),
    );
    if (decision) {
      const g = decision.kind === 'snooze-over' ? k : `${d.at}|${decision.keys[0]}`;
      push(groups, g, { d, decision, snoozedBy: snooze?.by });
      continue;
    }
    const row = owed.get(k);
    if (!row || (snooze && t < Date.parse(snooze.until))) continue;
    const g =
      kindOfKey(row.key) === 'snooze-over'
        ? k
        : [d.at, row.key, row.sent_at, row.attempts, row.pending].join('|');
    push(retries, g, { d, row, snoozedBy: snooze?.by });
  }

  // One alert that fails must not stop the others; the sweep as a whole still counts as failed.
  const errors: unknown[] = [];
  const each = async (work: () => Promise<void>) => {
    // NFR-406: with no calls left, nothing more is claimed: the next sweep sends it.
    if (c.callsLeft < 1) return;
    try {
      await work();
    } catch (err) {
      errors.push(err);
    }
  };
  // New stages before retries: a channel that is down must not hold up a new alert.
  for (const members of groups.values()) await each(() => sendStage(c, members));
  for (const members of retries.values()) await each(() => retryStage(c, members));
  for (const row of bpOwed) await each(() => retryBpAlert(c, row));

  if (result.open || result.retried) console.log(JSON.stringify({ event: 'sweep', ...result }));
  if (errors.length) throw errors[0];
  // NFR-403 (IMP-239): only a sweep that got this far counts as finished.
  await env.DB.prepare('UPDATE circle SET last_sweep_at = ? WHERE id = ?')
    .bind(new Date(t).toISOString(), circle.id)
    .run();
  return result;
}

/** The words for one stage: a single dose or a combined alert (FR-412). */
function words(
  c: Courier,
  key: string,
  minutesLate: number,
  snoozedBy?: string,
): (doses: Dose[]) => AlertText {
  const kind = kindOfKey(key);
  const dad = c.circle.recipient_name;
  return (doses) =>
    kind === 'snooze-over'
      ? alertText(doses[0]!, kind, minutesLate, dad, snoozedBy)
      : groupText(doses, kind, minutesLate, dad);
}

/** Claim a stage for these doses, send it, and write down what happened. */
async function sendStage(
  c: Courier,
  members: (OpenDose & { decision: AlertDecision })[],
): Promise<void> {
  const db = c.env.DB;
  const { d: first, decision, snoozedBy } = members[0]!;
  const [key, ...markers] = decision.keys as [string, ...string[]];
  const ids = JSON.stringify(members.map((m) => m.d.itemId));
  const ts = new Date(c.t).toISOString();
  // Claim the alert first: a second sweep running at the same moment sends nothing (FR-405). It is
  // owed in full until its outcome is written, so a sweep that dies here loses nothing (FR-409).
  const claim = (k: string, pending: string | null, delivered: string | null) =>
    db
      .prepare(
        `INSERT OR IGNORE INTO alert_sent (item_id, scheduled_at, key, sent_at, pending, delivered_at)
         SELECT j.value, ?1, ?2, ?3, ?4, ?5 FROM json_each(?6) j
         WHERE ${unmarked('j.value', '?1')} RETURNING item_id`,
      )
      .bind(first.at, k, ts, pending, delivered, ids);
  const [claims] = await db.batch<{ item_id: string }>([
    claim(key, ALL_PENDING, null),
    // Markers only: the delivery outcome lives on the claim row.
    ...markers.map((k) => claim(k, null, ts)),
  ]);
  const won = new Set(claims!.results.map((r) => r.item_id));
  const doses = members.map((m) => m.d).filter((d) => won.has(d.itemId));
  if (!doses.length) return;
  c.result.sent += doses.length;
  const compose = words(c, key, decision.minutesLate, snoozedBy);
  const { failed, writes } = await send(c, { doses, compose });
  await db.batch([...writes, outcome(c, doses, first.at, key, failed)]);
}

/** FR-409: resend a stage to the channels its last attempt failed on. */
async function retryStage(c: Courier, members: (OpenDose & { row: SentRow })[]): Promise<void> {
  const { row, snoozedBy } = members[0]!;
  const targets = owedNow(row, c.t);
  if (!targets) return;
  const won = await reclaim(
    c,
    row,
    members.map((m) => m.d.itemId),
  );
  const doses = members.map((m) => m.d).filter((d) => won.has(d.itemId));
  if (!doses.length) return;
  // Same words as the first attempt: minutes late are counted from that attempt.
  const minutesLate = Math.floor((Date.parse(row.sent_at) - Date.parse(row.scheduled_at)) / MINUTE);
  const compose = words(c, row.key, minutesLate, snoozedBy);
  const { failed, writes } = await send(c, { doses, compose }, { retry: targets });
  await c.env.DB.batch([
    ...writes,
    outcome(c, doses, row.scheduled_at, row.key, failed),
    ...notTried(c, doses, row.scheduled_at, row.key, failed),
  ]);
}

/**
 * FR-409 (IMP-357): a retry whose owed channels were all held back by the call budget (NFR-406)
 * tried nothing, so it does not count as one of the 3 attempts.
 */
function notTried(
  c: Courier,
  about: { itemId: string }[],
  at: string,
  key: string,
  failed: DeliveryFailure[],
): D1PreparedStatement[] {
  if (!failed.length || failed.some((f) => f.error !== HELD)) return [];
  return [
    c.env.DB.prepare(
      `UPDATE alert_sent SET attempts = attempts - 1
       WHERE item_id IN (SELECT value FROM json_each(?)) AND scheduled_at = ? AND key = ?
         AND attempts > 0`,
    ).bind(JSON.stringify(about.map((a) => a.itemId)), at, key),
  ];
}

/** Take a failed stage for another attempt: of two sweeps running at once, only one gets it. */
async function reclaim(c: Courier, row: SentRow, itemIds: string[]): Promise<Set<string>> {
  const { results } = await c.env.DB.prepare(
    `UPDATE alert_sent SET attempts = attempts + 1
     WHERE item_id IN (SELECT value FROM json_each(?)) AND scheduled_at = ? AND key = ?
       AND attempts = ? AND pending IS NOT NULL
       AND ${unmarked('alert_sent.item_id', 'alert_sent.scheduled_at')}
     RETURNING item_id`,
  )
    .bind(JSON.stringify(itemIds), row.scheduled_at, row.key, row.attempts)
    .all<{ item_id: string }>();
  c.result.retried += results.length;
  return new Set(results.map((r) => r.item_id));
}

/** FR-410: what happened to this stage's delivery. */
function outcome(
  c: Courier,
  about: { itemId: string }[],
  at: string,
  key: string,
  failed: DeliveryFailure[],
): D1PreparedStatement {
  const ts = new Date(c.t).toISOString();
  const error = failed.map((f) => `${f.target.split(':')[0]}: ${f.error}`).join('; ');
  return c.env.DB.prepare(
    `UPDATE alert_sent SET delivered_at = ?, pending = ?, last_error = ?
     WHERE item_id IN (SELECT value FROM json_each(?)) AND scheduled_at = ? AND key = ?`,
  ).bind(
    failed.length ? null : ts,
    failed.length ? JSON.stringify(failed.map((f) => f.target)) : null,
    failed.length ? `${ts} ${error}`.slice(0, 300) : null,
    JSON.stringify(about.map((a) => a.itemId)),
    at,
    key,
  );
}

/** 004 FR-340: the BP limit alert's row in alert_sent: item `bp:<measurement id>`, this key. */
const BP_KEY = 'bp';
const bpItem = (measurementId: string) => `bp:${measurementId}`;

/**
 * 004 FR-340 (IMP-245): tell everyone about a reading at or above the family's limit. It is
 * claimed before this returns, so the sweep retries what fails; the caller runs `send` after
 * its reply. Null when the reading it `replaces` has been alerted already.
 */
export async function claimBpAlert(
  c: Courier,
  measurementId: string,
  replaces: string | null = null,
): Promise<{ send: () => Promise<void> } | null> {
  const ts = new Date(c.t).toISOString();
  const row = await c.env.DB.prepare(
    `INSERT OR IGNORE INTO alert_sent (item_id, scheduled_at, key, sent_at, pending, delivered_at)
     SELECT ?1, ?2, ?3, ?2, iif(told, NULL, ?4), iif(told, ?2, NULL)
     FROM (SELECT EXISTS (SELECT 1 FROM alert_sent
       WHERE item_id = ?5 AND key = ?3 AND delivered_at IS NOT NULL) AS told)
     RETURNING pending`,
  )
    .bind(bpItem(measurementId), ts, BP_KEY, ALL_PENDING, replaces && bpItem(replaces))
    .first<{ pending: string | null }>();
  return row?.pending ? { send: () => sendBpAlert(c, measurementId, ts) } : null;
}

async function sendBpAlert(
  c: Courier,
  measurementId: string,
  at: string,
  retry?: ReadonlySet<string>,
): Promise<void> {
  const { circle } = c;
  const about = [{ itemId: bpItem(measurementId) }];
  const m = await c.env.DB.prepare(
    `SELECT x.systolic, x.diastolic, x.taken_at, p.name FROM measurement x
     JOIN member p ON p.id = x.recorded_by WHERE x.id = ? AND x.removed_at IS NULL`,
  )
    .bind(measurementId)
    .first<{ systolic: number; diastolic: number; taken_at: string; name: string }>();
  const limit = { systolic: circle.bp_alert_systolic, diastolic: circle.bp_alert_diastolic };
  // Removed, changed, or the limit was turned off meanwhile: nothing is owed any more. It was not
  // delivered either, so it is closed without a delivered time.
  if (!m || !overBpLimit(m.systolic, m.diastolic, limit)) {
    await c.env.DB.prepare(
      'UPDATE alert_sent SET pending = NULL WHERE item_id = ? AND scheduled_at = ? AND key = ?',
    )
      .bind(about[0]!.itemId, at, BP_KEY)
      .run();
    return;
  }
  const dad = circle.recipient_name;
  const when = formatHHMM(utcToLocal(m.taken_at, circle.time_zone).hhmm);
  const reading = `${m.systolic}/${m.diastolic}`;
  // In plain words: what was recorded, by whom, when. No advice.
  const compose = () => ({
    title: `${dad}'s blood pressure: ${reading}`,
    body: `${dad}'s blood pressure was recorded as ${reading} by ${m.name} at ${when}. That is at or above the family's alert limit of ${bpLimitText(limit)}.`,
    urgent: true,
  });
  const { failed, writes } = await send(
    c,
    { doses: [], compose, tag: `bp|${measurementId}` },
    { retry },
  );
  await c.env.DB.batch([
    ...writes,
    outcome(c, about, at, BP_KEY, failed),
    ...(retry ? notTried(c, about, at, BP_KEY, failed) : []),
  ]);
}

async function retryBpAlert(c: Courier, row: SentRow): Promise<void> {
  const targets = owedNow(row, c.t);
  if (!targets) return;
  if (!(await reclaim(c, row, [row.item_id])).size) return;
  await sendBpAlert(c, row.item_id.slice(bpItem('').length), row.scheduled_at, targets);
}

/** A channel a delivery did not reach: `telegram` or `push:<subscription id>`. */
export interface DeliveryFailure {
  target: string;
  error: string;
}

/** Everything one run of sending shares: who for, when, what it counted and what it may still use. */
export interface Courier {
  env: Env;
  circle: CircleRow;
  t: number;
  result: SweepResult;
  /** NFR-406: one VAPID signature per push service. */
  signed: SignedOrigins;
  /** NFR-406: outbound calls this run may still make. */
  callsLeft: number;
}

export function courier(env: Env, circle: CircleRow, t: number): Courier {
  return { env, circle, t, result: noResult(), signed: new Map(), callsLeft: MAX_CALLS };
}

interface Message {
  /** The doses it is about (they share one time); none for a test or a BP alert. */
  doses: Dose[];
  /** The words for these doses: a phone that ended the alarm for some gets the rest (FR-412). */
  compose: (doses: Dose[]) => AlertText;
  /** Notifications with the same tag replace each other; for a message without doses. */
  tag?: string;
}

interface Reach {
  /** 006 FR-502: the connect test goes to the group, not to every phone. */
  telegramOnly?: boolean;
  /** 007 FR-603: one member's phones, not the group. */
  member?: string;
  /** FR-409: a retry, to these channels only (`all` = every one). */
  retry?: ReadonlySet<string>;
}

/** Send one alert and store what the channels answered. Returns those it failed on. */
export async function deliver(
  c: Courier,
  msg: Message,
  to: Reach = {},
): Promise<DeliveryFailure[]> {
  const { failed, writes } = await send(c, msg, to);
  if (writes.length) await c.env.DB.batch(writes);
  return failed;
}

const HELD = 'held for the next sweep';

/**
 * Send one alert on every channel that is set up (006, 007), all at once (FR-414). Returns the
 * channels it failed on and the writes that record the rest, for the caller's one batch
 * (NFR-406). A subscription the push service says is gone is dropped, not a failure.
 */
async function send(
  c: Courier,
  msg: Message,
  to: Reach = {},
): Promise<{ failed: DeliveryFailure[]; writes: D1PreparedStatement[] }> {
  const { env, circle, result } = c;
  const ts = new Date(c.t).toISOString();
  const failed: DeliveryFailure[] = [];
  const writes: D1PreparedStatement[] = [];
  const wants = (target: string) => !to.retry || to.retry.has(ALL) || to.retry.has(target);
  // Read before anything is sent, so a database error cannot leave half of it out.
  const phones = to.telegramOnly
    ? []
    : (await phonesFor(c, msg, to)).filter((p) => wants(p.target));

  const telegram = async () => {
    const token = env.TELEGRAM_BOT_TOKEN;
    if (to.member || !token || !circle.telegram_chat_id || !wants('telegram')) return;
    const link = circle.app_url ? `\n${circle.app_url}/` : '';
    const tries = Math.min(TELEGRAM_TRIES, c.callsLeft);
    if (!tries) {
      failed.push({ target: 'telegram', error: HELD });
      return;
    }
    c.callsLeft -= tries;
    const r = await sendTelegram(
      token,
      circle.telegram_chat_id,
      `${msg.compose(msg.doses).body}${link}`,
      tries,
    );
    c.callsLeft += tries - r.calls;
    let lastError: string | null = null;
    if (r.ok) result.telegram++;
    else {
      result.failures++;
      failed.push({ target: 'telegram', error: r.error });
      console.error(JSON.stringify({ event: 'telegram_failed', error: r.error }));
      lastError = `${ts} ${r.error}`.slice(0, 300);
    }
    if (lastError === circle.telegram_last_error) return;
    circle.telegram_last_error = lastError;
    writes.push(
      env.DB.prepare('UPDATE circle SET telegram_last_error = ? WHERE id = ?').bind(
        lastError,
        circle.id,
      ),
    );
  };

  const push = async () => {
    const vapid = vapidOf(env);
    if (!vapid) return;
    // Telegram has set its calls aside by now: it starts first, below.
    const n = Math.min(phones.length, c.callsLeft);
    c.callsLeft -= n;
    for (const p of phones.slice(n)) failed.push({ target: p.target, error: HELD });
    const now = phones.slice(0, n);
    const answers = await Promise.all(
      now.map((p) => sendPush(p.sub, p.payload, vapid, c.t, c.signed)),
    );
    const ids = (answer: string) =>
      now.filter((_, i) => answers[i] === answer).map((p) => p.sub.id);
    const [ok, gone, error] = [ids('ok'), ids('gone'), ids('error')];
    result.push += ok.length;
    result.pushGone += gone.length;
    result.failures += error.length;
    for (const id of error) failed.push({ target: `push:${id}`, error: 'push service error' });
    const forIds = (sql: string, list: string[], ...values: string[]) => {
      if (list.length)
        writes.push(
          env.DB.prepare(`${sql} WHERE id IN (SELECT value FROM json_each(?))`).bind(
            ...values,
            JSON.stringify(list),
          ),
        );
    };
    forIds('UPDATE push_subscription SET last_ok_at = ?, fail_count = 0', ok, ts);
    forIds('DELETE FROM push_subscription', gone);
    // 007 FR-616 (IMP-244): alerts in a row, so a retry of the same alert is not counted again.
    forIds(
      `UPDATE push_subscription SET last_error_at = ?${to.retry ? '' : ', fail_count = fail_count + 1'}`,
      error,
      ts,
    );
  };

  await Promise.all([telegram(), push()]);
  return { failed, writes };
}

interface PhoneSend {
  target: string;
  sub: { id: string; endpoint: string; p256dh: string; auth: string };
  payload: object;
}

/** The phones a message goes to, each with its own words: not those that ended the alarm (FR-407). */
async function phonesFor(c: Courier, msg: Message, to: Reach): Promise<PhoneSend[]> {
  const { env, circle } = c;
  if (!vapidOf(env)) return [];
  const at = msg.doses[0]?.at;
  const [{ results: subs }, mutes] = await Promise.all([
    env.DB.prepare(
      `SELECT p.id, p.member_id, p.endpoint, p.p256dh, p.auth FROM push_subscription p
       JOIN member m ON m.id = p.member_id AND m.removed_at IS NULL
       WHERE m.circle_id = ? ${to.member ? 'AND m.id = ?' : ''}`,
    )
      .bind(circle.id, ...(to.member ? [to.member] : []))
      .all<PhoneSend['sub'] & { member_id: string }>(),
    at
      ? env.DB.prepare('SELECT member_id, item_id FROM alert_mute WHERE scheduled_at = ?')
          .bind(at)
          .all<{ member_id: string; item_id: string }>()
      : null,
  ]);
  const muted = new Set(mutes?.results.map((x) => `${x.member_id}|${x.item_id}`));
  const out: PhoneSend[] = [];
  for (const { member_id, ...sub } of subs) {
    const mine = msg.doses.filter((d) => !muted.has(`${member_id}|${d.itemId}`));
    if (msg.doses.length && !mine.length) continue;
    const text = msg.compose(mine);
    const refs = mine.map((d) => ({ itemId: d.itemId, at: d.at }));
    const one = refs.length === 1 ? refs[0]! : null;
    const payload = {
      title: text.title,
      body: text.body,
      urgent: text.urgent,
      tag: one ? `${one.itemId}|${one.at}` : refs.length ? `group|${at}` : (msg.tag ?? 'test'),
      dose: one,
      doses: refs,
      url: '/',
    };
    // A push payload must stay under 4 KB: past that, the buttons go and the app opens instead.
    if (JSON.stringify(payload).length > 3000) payload.doses = [];
    out.push({ target: `push:${sub.id}`, sub, payload });
  }
  return out;
}

/** NFR-405: alert bookkeeping is kept this long after the dose's time. */
const KEEP_MS = 7 * 24 * 60 * MINUTE;

/** NFR-405 (IMP-241): once a day, at this minute (UTC), from the cron trigger. */
export const isPruneTime = (t: Date) => t.getUTCHours() === 10 && t.getUTCMinutes() === 17;

/**
 * NFR-405: drop old delivery bookkeeping. Dose records and readings are never touched. An old dose
 * can be snoozed today, so its snooze and what was sent for it are kept as long (FR-411).
 */
export async function pruneAlerts(env: Env, t = now().getTime()): Promise<void> {
  const before = new Date(t - KEEP_MS).toISOString();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM alert_sent WHERE scheduled_at < ?1 AND sent_at < ?1').bind(before),
    env.DB.prepare(
      `DELETE FROM dose_snooze
       WHERE circle_id IN (SELECT id FROM circle) AND scheduled_at < ?1 AND until < ?1`,
    ).bind(before),
    env.DB.prepare('DELETE FROM alert_mute WHERE scheduled_at < ?').bind(before),
  ]);
}
