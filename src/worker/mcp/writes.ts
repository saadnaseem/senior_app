// 014 (D-034): the tools that write. They save through the same functions as a tap in the app
// (`createReading`, `removeReading`), so the value rules, the correction window, the BP limit
// alert and the live update are the app's own.
import type { z } from 'zod';
import {
  agentEntryLine,
  agentTime,
  matchItem,
  matchProblem,
  type AgentEntry,
} from '../../shared/agent';
import {
  NOTE_MAX,
  bpLimitText,
  bpProblems,
  bpUnusual,
  entryText,
  overBpLimit,
  urineProblem,
  urineUnusual,
  type Measurement,
} from '../../shared/measurements';
import { optionalText, versionAt } from '../../shared/schedule';
import type { measurementBody } from '../../shared/schemas';
import { careDate, utcToLocal } from '../../shared/tz';
import type { Env } from '../env';
import type { LiveConnection } from '../lib/agents';
import { now } from '../lib/clock';
import { AppError } from '../lib/http';
import { notifyHub } from '../lib/hub';
import { loadItems } from '../lib/today';
import {
  asMeasurement,
  createReading,
  loadStored,
  removeReading,
  type Writer,
} from '../routes/measurements';

/** One tool call: who is calling, and where work that outlives the answer goes. */
export interface AgentCall {
  env: Env;
  who: LiveConnection;
  later(p: Promise<unknown>): void;
}

export interface Answer {
  text: string;
  facts: AgentEntry;
}

export interface LogReadingArgs {
  kind: 'urine' | 'bp' | 'other';
  ml?: number;
  systolic?: number;
  diastolic?: number;
  pulse?: number;
  item?: string;
  value?: number;
  time?: string;
  note?: string;
  dry_run?: boolean;
  request_id?: string;
}

/** FR-1417's own words. */
export const ONLY_OWN = 'Only entries made through this assistant can be undone here.';
/** FR-1423. */
const REQUEST_HOURS = 24;
const REQUEST_ID_MAX = 100;
/** A first call that has not answered after this long did not finish. */
const STILL_SAVING_MS = 30_000;

const invalid = (field: string, message: string) =>
  new AppError('invalid_input', { fields: [field] }, message);

function writer(call: AgentCall, dryRun: boolean): Writer {
  const { env, who } = call;
  return {
    env,
    circle: who.circle,
    member: who.member,
    agent: { id: who.connection.id, name: who.connection.client_name },
    dryRun,
    // FR-1432: open phones hear of it as they do of a tap.
    changed: () => call.later(notifyHub(env, who.circle.id)),
    later: call.later,
  };
}

/**
 * FR-1423: a write that carries a `request_id` runs once. The same id from the same connection
 * within 24 hours gets the first call's answer and saves nothing. A call that was refused saved
 * nothing and is not remembered, so the same id may be sent again once the problem is fixed.
 */
async function once(
  call: AgentCall,
  requestId: string | undefined,
  run: () => Promise<Answer>,
): Promise<Answer> {
  if (requestId === undefined) return run();
  if (!requestId || requestId.length > REQUEST_ID_MAX)
    throw invalid('request_id', `request_id: 1 to ${REQUEST_ID_MAX} characters.`);
  const db = call.env.DB;
  const id = call.who.connection.id;
  const t = now().getTime();
  const ts = new Date(t).toISOString();
  const [, reserved] = await db.batch([
    db
      .prepare('DELETE FROM agent_request WHERE created_at < ?')
      .bind(new Date(t - REQUEST_HOURS * 3_600_000).toISOString()),
    db
      .prepare(
        `INSERT INTO agent_request (connection_id, request_id, created_at) VALUES (?, ?, ?)
         ON CONFLICT DO NOTHING`,
      )
      .bind(id, requestId, ts),
  ]);
  const mine = 'connection_id = ? AND request_id = ?';
  if (!reserved!.meta.changes) {
    const first = await db
      .prepare(`SELECT answer, created_at FROM agent_request WHERE ${mine}`)
      .bind(id, requestId)
      .first<{ answer: string | null; created_at: string }>();
    if (first?.answer) return JSON.parse(first.answer) as Answer;
    // The first call is between its save and its answer, or stopped there.
    throw new AppError(
      'conflict_retry',
      {},
      first && t - Date.parse(first.created_at) < STILL_SAVING_MS
        ? 'The first call with this request_id is still being saved. Try again in a moment.'
        : 'The first call with this request_id did not finish. Read the day with get_day to see whether it was saved, then use a new request_id.',
    );
  }
  let answer: Answer;
  try {
    answer = await run();
  } catch (err) {
    // An AppError is a refusal: nothing was saved, so the id is free again. Anything else may
    // have failed after the save, and the id stays taken so a retry cannot save twice.
    if (err instanceof AppError)
      await db
        .prepare(`DELETE FROM agent_request WHERE ${mine} AND answer IS NULL`)
        .bind(id, requestId)
        .run();
    throw err;
  }
  await db
    .prepare(`UPDATE agent_request SET answer = ? WHERE ${mine}`)
    .bind(JSON.stringify(answer), id, requestId)
    .run();
  return answer;
}

async function urineTotal(db: D1Database, circleId: string, date: string): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COALESCE(SUM(volume_ml), 0) AS ml FROM measurement
       WHERE circle_id = ? AND care_date = ? AND kind = 'urine' AND removed_at IS NULL`,
    )
    .bind(circleId, date)
    .first<{ ml: number }>();
  return row?.ml ?? 0;
}

/** FR-1430: the entry as the assistant is told of it. */
async function answerFor(
  call: AgentCall,
  m: Measurement,
  action: 'log' | 'undo',
  dryRun: boolean,
): Promise<Answer> {
  const { circle, member, connection } = call.who;
  const zone = circle.time_zone;
  const t = now().getTime();
  const at = utcToLocal(m.takenAt, zone);
  const today = careDate(t, zone);
  const kind = m.kind === 'custom' ? 'other' : m.kind;
  const facts: AgentEntry = {
    saved: action === 'log' && !dryRun,
    removed: action === 'undo' && !dryRun,
    dryRun,
    entry: m.id || null,
    kind,
    name: kind === 'urine' ? 'Urine' : kind === 'bp' ? 'BP' : (m.name ?? 'Entry'),
    value:
      kind === 'urine'
        ? `${m.volumeMl} mL`
        : kind === 'bp'
          ? `${m.systolic}/${m.diastolic}${m.pulse !== null ? ` pulse ${m.pulse}` : ''}`
          : entryText(m.value, m.unit).replace(/^Done$/, 'done'),
    date: at.date,
    time: at.hhmm,
    timeZone: zone,
    addedLater: at.date < today,
    by: `${member.name} via ${connection.client_name}`,
    ...(m.note ? { note: m.note } : {}),
  };
  if (kind === 'urine') {
    // A dry run changed nothing, so the total is worked out as it would be.
    const change = !dryRun ? 0 : action === 'log' ? (m.volumeMl ?? 0) : -(m.volumeMl ?? 0);
    facts.urineTotalMl = (await urineTotal(call.env.DB, circle.id, at.date)) + change;
  }
  if (action === 'log') {
    if (kind === 'bp' ? bpUnusual(m.systolic, m.diastolic, m.pulse) : urineUnusual(m.volumeMl))
      facts.checkNumber = true;
    const limit = { systolic: circle.bp_alert_systolic, diastolic: circle.bp_alert_diastolic };
    if (kind === 'bp' && overBpLimit(m.systolic!, m.diastolic!, limit))
      facts.atOrOverLimit = bpLimitText(limit);
  }
  return { text: agentEntryLine(facts, action, circle.recipient_name, today), facts };
}

/** FR-1412: fields that belong to another kind are refused, never dropped unseen. */
function onlyFields(args: LogReadingArgs, allowed: (keyof LogReadingArgs)[]): void {
  const own: (keyof LogReadingArgs)[] = ['ml', 'systolic', 'diastolic', 'pulse', 'item', 'value'];
  const extra = own.filter((f) => args[f] !== undefined && !allowed.includes(f));
  if (extra.length)
    throw invalid(
      extra[0]!,
      `Kind "${args.kind}" takes ${allowed.join(', ')}; not ${extra.join(', ')}.`,
    );
}

/** FR-1420: the Other item a name means, among those that take a reading at `at`. */
async function otherItem(call: AgentCall, said: string | undefined, at: number) {
  const items = await loadItems(call.env.DB, call.who.circle.id);
  const live = items.flatMap((i) => {
    const v = versionAt(i.versions, at);
    return v ? [{ id: i.id, kind: i.kind, name: v.name, doseText: v.doseText, v }] : [];
  });
  // What "Log a reading" offers in the app: no set times, or a unit (get_day's `other`).
  const loggable = live.filter(
    (i) => i.kind === 'custom' && (i.v.times.length === 0 || i.v.unit !== null),
  );
  const m = matchItem(said ?? '', loggable);
  if (m.item) return m.item;
  // A medicine or a timed item is marked as a dose, which the assistant cannot do yet.
  const dose = said ? matchItem(said, live).item : undefined;
  throw new AppError(
    'item_not_found',
    { candidates: m.names },
    dose
      ? `${dose.name} is marked as a dose in the app, not logged as a reading. An assistant cannot mark doses yet.`
      : matchProblem(said ?? '', m),
  );
}

/** FR-1412. */
export async function logReading(call: AgentCall, args: LogReadingArgs): Promise<Answer> {
  const dryRun = args.dry_run === true;
  const run = async (): Promise<Answer> => {
    const { circle } = call.who;
    const t = now().getTime();
    // FR-1421: read in the care recipient's zone.
    const when = agentTime(args.time, {
      zone: circle.time_zone,
      now: t,
      recipient: circle.recipient_name,
    });
    if ('problem' in when) throw invalid('time', when.problem);
    const takenAt = new Date(when.at).toISOString();
    const note = args.note ?? null;
    if ([...(optionalText(note) ?? '')].length > NOTE_MAX)
      throw invalid('note', `Keep the note to ${NOTE_MAX} characters.`);

    let body: z.infer<typeof measurementBody>;
    if (args.kind === 'urine') {
      onlyFields(args, ['ml']);
      if (args.ml === undefined) throw invalid('ml', urineProblem(null)!);
      body = { kind: 'urine', volumeMl: args.ml, note, takenAt };
    } else if (args.kind === 'bp') {
      onlyFields(args, ['systolic', 'diastolic', 'pulse']);
      const { systolic, diastolic } = args;
      if (systolic === undefined || diastolic === undefined) {
        const p = bpProblems(systolic ?? null, diastolic ?? null, args.pulse ?? null);
        throw new AppError('invalid_input', { fields: Object.keys(p) }, Object.values(p).join(' '));
      }
      body = { kind: 'bp', systolic, diastolic, pulse: args.pulse ?? null, note, takenAt };
    } else {
      onlyFields(args, ['item', 'value']);
      const item = await otherItem(call, args.item, when.at);
      body = { kind: 'custom', itemId: item.id, value: args.value ?? null, note, takenAt };
    }
    return answerFor(call, await createReading(writer(call, dryRun), body), 'log', dryRun);
  };
  // FR-1424: a dry run saves nothing, so there is nothing to remember under its request_id.
  return dryRun ? run() : once(call, args.request_id, run);
}

/** FR-1417. */
export async function undoEntry(
  call: AgentCall,
  args: { entry: string; dry_run?: boolean; request_id?: string },
): Promise<Answer> {
  const dryRun = args.dry_run === true;
  const run = async (): Promise<Answer> => {
    const { circle, member, connection } = call.who;
    const db = call.env.DB;
    const old = await loadStored(db, circle.id, args.entry.trim());
    // An entry from a phone, from another assistant, or no entry at all: the same answer.
    if (!old || old.agent_connection_id !== connection.id)
      throw new AppError('not_allowed', {}, ONLY_OWN);
    const by = `${member.name} via ${connection.client_name}`;
    const was = await asMeasurement(db, circle.id, old, old, old.id, by);
    await removeReading(writer(call, dryRun), old.id);
    return answerFor(call, was, 'undo', dryRun);
  };
  return dryRun ? run() : once(call, args.request_id, run);
}
