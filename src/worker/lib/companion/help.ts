// 019 FR-1930 to FR-1935: a call for help. The button, the AI and the danger check all come here.
import { HELP_EVERY_MS, HELP_SENDS, REASON_LIMIT, type HelpAlarm } from '../../../shared/companion';
import type { Env } from '../../env';
import { courier, deliver, type Courier } from '../alerts';
import { now } from '../clock';
import type { CircleRow } from '../db';
import { talksFor } from '../hub';

const HOUR = 60 * 60_000;
/** A sweep runs each minute, a little early or late. */
const SLACK_MS = 10_000;

/** FR-1935: a lock screen says who, never why. */
async function sendHelp(c: Courier, id: string): Promise<boolean> {
  const name = c.circle.recipient_name;
  const before = c.result.push + c.result.telegram;
  await deliver(c, {
    doses: [],
    tag: `help|${id}`,
    compose: () => ({
      title: `${name} asked for help`,
      body: `${name} asked for help. Open the app.`,
      urgent: true,
    }),
  });
  const reached = c.result.push + c.result.telegram - before;
  await c.env.DB.prepare('UPDATE help_alarm SET reached = ? WHERE id = ?').bind(reached, id).run();
  return reached > 0;
}

/**
 * Raise an alarm, or join the one already open: the button and the AI together ring once. One left
 * unanswered for over two minutes rings again from the start.
 */
export async function raiseHelp(
  env: Env,
  circle: CircleRow,
  memberId: string,
  source: HelpAlarm['source'],
  reason: string,
): Promise<{ id: string; reached: boolean }> {
  const t = now().getTime();
  const ts = new Date(t).toISOString();
  const words = reason.trim().slice(0, REASON_LIMIT);
  const row = await env.DB.prepare(
    `INSERT INTO help_alarm (id, circle_id, member_id, source, reason, raised_at, last_sent_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
     ON CONFLICT (circle_id) WHERE answered_at IS NULL DO UPDATE SET
       member_id = excluded.member_id, source = excluded.source, reason = excluded.reason,
       raised_at = excluded.raised_at, last_sent_at = excluded.last_sent_at, sends = 1, reached = 0
     WHERE last_sent_at <= ?7
     RETURNING id`,
  )
    .bind(
      crypto.randomUUID(),
      circle.id,
      memberId,
      source,
      words,
      ts,
      new Date(t - HELP_EVERY_MS).toISOString(),
    )
    .first<{ id: string }>();
  if (row) return { id: row.id, reached: await sendHelp(courier(env, circle, t), row.id) };
  // Sent moments ago. A reason is added when the first one had none (the button).
  const open = await env.DB.prepare(
    `UPDATE help_alarm SET reason = CASE WHEN reason = '' THEN ? ELSE reason END
     WHERE circle_id = ? AND answered_at IS NULL RETURNING id, reached`,
  )
    .bind(words, circle.id)
    .first<{ id: string; reached: number }>();
  // Answered between the two statements: someone has it.
  return open ? { id: open.id, reached: open.reached > 0 } : { id: '', reached: true };
}

/** FR-1933: every 2 minutes, up to 10 times, until someone is on it. */
export async function repeatHelp(c: Courier): Promise<void> {
  const row = await c.env.DB.prepare(
    `UPDATE help_alarm SET sends = sends + 1, last_sent_at = ?1
     WHERE circle_id = ?2 AND answered_at IS NULL AND sends < ?3 AND last_sent_at <= ?4
     RETURNING id`,
  )
    .bind(
      new Date(c.t).toISOString(),
      c.circle.id,
      HELP_SENDS,
      new Date(c.t - HELP_EVERY_MS + SLACK_MS).toISOString(),
    )
    .first<{ id: string }>();
  if (row) await sendHelp(c, row.id);
}

/** The alarm still open, or the latest one of the last hour (FR-1934). */
export async function latestHelp(db: D1Database, circleId: string): Promise<HelpAlarm | null> {
  const r = await db
    .prepare(
      `SELECT h.id, h.raised_at, h.reason, h.source, h.reached, m.name, a.name AS answered_name,
              h.answered_at
       FROM help_alarm h JOIN member m ON m.id = h.member_id LEFT JOIN member a ON a.id = h.answered_by
       WHERE h.circle_id = ? AND (h.answered_at IS NULL OR h.raised_at >= ?)
       ORDER BY h.answered_at IS NULL DESC, h.raised_at DESC LIMIT 1`,
    )
    .bind(circleId, new Date(now().getTime() - HOUR).toISOString())
    .first<{
      id: string;
      raised_at: string;
      reason: string;
      source: HelpAlarm['source'];
      reached: number;
      name: string;
      answered_name: string | null;
      answered_at: string | null;
    }>();
  return (
    r && {
      id: r.id,
      at: r.raised_at,
      from: r.name,
      reason: r.reason,
      source: r.source,
      reached: r.reached > 0,
      answeredBy: r.answered_at ? (r.answered_name ?? 'Someone') : null,
    }
  );
}

/** News for the conversations going on now. Never fails the request it comes from. */
export async function tellTalks(
  env: Env,
  circleId: string,
  news: { stop?: true; answered?: string; helped?: { member: string; reached: boolean } },
): Promise<void> {
  try {
    await talksFor(env, circleId).fetch('https://hub/talks/news', {
      method: 'POST',
      body: JSON.stringify(news),
    });
  } catch (err) {
    console.error(JSON.stringify({ event: 'talks_news_failed', message: (err as Error).message }));
  }
}
