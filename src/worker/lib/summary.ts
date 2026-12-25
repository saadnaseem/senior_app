// 006 FR-506 to FR-509 (D-030): the evening summary to the Telegram group, checked every minute
// by the cron trigger next to the alert sweep.
import { SUMMARY_WINDOW_MS, summaryText } from '../../shared/summary';
import { careDate, localToUtc } from '../../shared/tz';
import type { Env } from '../env';
import { dayMeasurements } from '../routes/measurements';
import { now } from './clock';
import { getCircle } from './db';
import { sendTelegram } from './telegram';
import { dosesFor } from './today';

export type SummaryOutcome = 'off' | 'not-yet' | 'done' | 'sent' | 'failed';

export async function sendSummary(env: Env, t = now().getTime()): Promise<SummaryOutcome> {
  const circle = await getCircle(env.DB);
  if (!circle || circle.summary_hour === null || !circle.telegram_chat_id) return 'off';
  if (!env.TELEGRAM_BOT_TOKEN) return 'off';
  const zone = circle.time_zone;
  const date = careDate(t, zone);
  const hh = `${String(circle.summary_hour).padStart(2, '0')}:00`;
  const due = localToUtc(date, hh, zone);
  // FR-509: from the summary hour until an hour after it; outside that, a missed day is skipped.
  if (t < due || t >= due + SUMMARY_WINDOW_MS) return 'not-yet';
  if (circle.summary_sent_date === date) return 'done';
  // FR-506: only one of two sweeps running at once claims today's summary.
  const claim = await env.DB.prepare(
    `UPDATE circle SET summary_sent_date = ?
     WHERE id = ? AND (summary_sent_date IS NULL OR summary_sent_date <> ?)`,
  )
    .bind(date, circle.id, date)
    .run();
  if (!claim.meta.changes) return 'done';

  // FR-509: released so the next sweep tries again.
  const release = () =>
    env.DB.prepare('UPDATE circle SET summary_sent_date = ? WHERE id = ? AND summary_sent_date = ?')
      .bind(circle.summary_sent_date, circle.id, date)
      .run();
  let text: string;
  try {
    const [doses, m] = await Promise.all([
      dosesFor(env.DB, circle, date, t),
      dayMeasurements(env.DB, circle, date, t),
    ]);
    text = summaryText({
      recipientName: circle.recipient_name,
      date,
      zone,
      now: t,
      doses,
      bp: m.bp,
      urine: m.urine,
      urineTotalMl: m.urineTotalMl,
      logs: m.logs,
      appUrl: circle.app_url,
    });
  } catch (e) {
    // IMP-170: a failure while building the text must not use up the day's one summary.
    await release();
    throw e;
  }
  const r = await sendTelegram(env.TELEGRAM_BOT_TOKEN, circle.telegram_chat_id, text);
  if (r.ok) {
    if (circle.telegram_last_error)
      await env.DB.prepare('UPDATE circle SET telegram_last_error = NULL WHERE id = ?')
        .bind(circle.id)
        .run();
    return 'sent';
  }
  // FR-509: recorded like an alert (FR-503), and released so the next sweep tries again.
  console.error(JSON.stringify({ event: 'summary_failed', error: r.error }));
  await env.DB.batch([
    // FR-509, FR-503 (IMP-357): with its time in front, as an alert's.
    env.DB.prepare('UPDATE circle SET telegram_last_error = ? WHERE id = ?').bind(
      `${new Date(t).toISOString()} ${r.error}`.slice(0, 300),
      circle.id,
    ),
    env.DB.prepare(
      'UPDATE circle SET summary_sent_date = ? WHERE id = ? AND summary_sent_date = ?',
    ).bind(circle.summary_sent_date, circle.id, date),
  ]);
  return 'failed';
}
