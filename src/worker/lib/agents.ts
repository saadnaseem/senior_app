// 014 (D-034): AI assistants connected to the chart. Every call is checked here, against D1:
// the OAuth library's own store (KV) can take a minute to forget a token.
import type { AgentConnection } from '../../shared/agent';
import type { Env } from '../env';
import { now, nowIso } from './clock';
import type { CircleRow, MemberRow } from './db';
import { networkOf, reserveAttempt } from './lockout';

/** What the connect page stores with the grant (completeAuthorization props). */
export interface AgentProps {
  connectionId: string;
  memberId: string;
  circleId: string;
}

export interface ConnectionRow {
  id: string;
  circle_id: string;
  member_id: string;
  client_id: string;
  client_name: string;
  pin_salt: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
  revoked_by: string | null;
  window_start: string | null;
  window_calls: number;
}

export interface LiveConnection {
  connection: ConnectionRow;
  member: MemberRow;
  circle: CircleRow;
}

/**
 * FR-1405: the connection behind a token, or null when it was disconnected, its member is no
 * longer in the family, or the family PIN is not the one it was connected under. The setting
 * (FR-1401) is the caller's to check: it stops a connection without ending it.
 */
export async function liveConnection(
  db: D1Database,
  props: Partial<AgentProps> | undefined,
): Promise<LiveConnection | null> {
  if (!props?.connectionId || !props.memberId || !props.circleId) return null;
  const [c, m, ci] = await db.batch([
    db
      .prepare('SELECT * FROM agent_connection WHERE id = ? AND revoked_at IS NULL')
      .bind(props.connectionId),
    db.prepare('SELECT * FROM member WHERE id = ? AND removed_at IS NULL').bind(props.memberId),
    db.prepare('SELECT * FROM circle WHERE id = ?').bind(props.circleId),
  ]);
  const connection = c?.results[0] as ConnectionRow | undefined;
  const member = m?.results[0] as MemberRow | undefined;
  const circle = ci?.results[0] as CircleRow | undefined;
  if (!connection || !member || !circle) return null;
  if (connection.member_id !== member.id || member.circle_id !== circle.id) return null;
  if (connection.pin_salt !== circle.pin_salt) return null;
  return { connection, member, circle };
}

/** FR-1434. */
export const CALLS_A_MINUTE = 30;
const MINUTE_MS = 60_000;

const waitSeconds = (start: string, t: number) =>
  Math.max(1, Math.ceil((Date.parse(start) + MINUTE_MS - t) / 1000));

/**
 * FR-1434: count one tool call; `wait` is the seconds left when it is over the limit, and `gone`
 * a connection that ended since it was read. One statement, so calls sent together are each
 * counted. A connection already known to be over the limit is refused without a write.
 */
export async function countCall(
  db: D1Database,
  connection: ConnectionRow,
): Promise<{ wait: number } | { gone: true } | null> {
  const t = now().getTime();
  const { window_start: start, window_calls: calls } = connection;
  if (start && calls >= CALLS_A_MINUTE && t - Date.parse(start) < MINUTE_MS)
    return { wait: waitSeconds(start, t) };
  const row = await db
    .prepare(
      `UPDATE agent_connection SET
         last_used_at = ?2,
         window_calls = CASE WHEN window_start > ?3 THEN window_calls + 1 ELSE 1 END,
         window_start = CASE WHEN window_start > ?3 THEN window_start ELSE ?2 END
       WHERE id = ?1 AND revoked_at IS NULL
       RETURNING window_start, window_calls`,
    )
    .bind(connection.id, new Date(t).toISOString(), new Date(t - MINUTE_MS).toISOString())
    .first<{ window_start: string; window_calls: number }>();
  if (!row) return { gone: true };
  return row.window_calls > CALLS_A_MINUTE ? { wait: waitSeconds(row.window_start, t) } : null;
}

/**
 * FR-1405: a new connection for this member. The same client connected again replaces its earlier
 * connection, as the OAuth library does with the grant.
 */
export async function addConnection(
  db: D1Database,
  c: { id: string; clientId: string; clientName: string; member: MemberRow; circle: CircleRow },
): Promise<void> {
  const ts = nowIso();
  await db.batch([
    db
      .prepare(
        `UPDATE agent_connection SET revoked_at = ?, revoked_by = ?
         WHERE member_id = ? AND client_id = ? AND revoked_at IS NULL`,
      )
      .bind(ts, c.member.id, c.member.id, c.clientId),
    db
      .prepare(
        `INSERT INTO agent_connection
           (id, circle_id, member_id, client_id, client_name, pin_salt, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(c.id, c.circle.id, c.member.id, c.clientId, c.clientName, c.circle.pin_salt, ts),
  ]);
}

/** FR-1405: the live connections this member may see: their own, or everyone's for an admin. */
export async function listConnections(
  db: D1Database,
  circle: CircleRow,
  member: MemberRow,
): Promise<AgentConnection[]> {
  const { results } = await db
    .prepare(
      `SELECT a.id, a.client_name, a.member_id, m.name AS member_name, a.created_at, a.last_used_at
         FROM agent_connection a JOIN member m ON m.id = a.member_id
        WHERE a.circle_id = ?1 AND a.revoked_at IS NULL AND m.removed_at IS NULL
          AND a.pin_salt = ?2 AND (?3 = 1 OR a.member_id = ?4)
        ORDER BY a.created_at, a.rowid`,
    )
    .bind(circle.id, circle.pin_salt, member.is_admin, member.id)
    .all<{
      id: string;
      client_name: string;
      member_id: string;
      member_name: string;
      created_at: string;
      last_used_at: string | null;
    }>();
  return results.map((r) => ({
    id: r.id,
    clientName: r.client_name,
    memberName: r.member_name,
    mine: r.member_id === member.id,
    connectedAt: r.created_at,
    lastUsedAt: r.last_used_at,
  }));
}

/**
 * FR-1405: Disconnect, for the member's own connection or, for an admin, any. The row decides, so
 * it is cut at the next call; then its tokens are deleted. Returns false when there is no such
 * live connection for this member.
 */
export async function disconnect(
  env: Env,
  circle: CircleRow,
  member: MemberRow,
  id: string,
): Promise<boolean> {
  const row = await env.DB.prepare(
    `UPDATE agent_connection SET revoked_at = ?1, revoked_by = ?2
      WHERE id = ?3 AND circle_id = ?4 AND revoked_at IS NULL AND (?5 = 1 OR member_id = ?2)
      RETURNING member_id`,
  )
    .bind(nowIso(), member.id, id, circle.id, member.is_admin)
    .first<{ member_id: string }>();
  if (!row) return false;
  try {
    await revokeGrants(env, row.member_id, id);
  } catch (err) {
    // The connection is already cut; what is left in KV is refused at its next refresh.
    console.error(
      JSON.stringify({ event: 'agent_grant_revoke_failed', message: (err as Error).message }),
    );
  }
  return true;
}

async function revokeGrants(env: Env, memberId: string, connectionId: string): Promise<void> {
  const oauth = env.OAUTH_PROVIDER;
  if (!oauth) return;
  let cursor: string | undefined;
  do {
    const page = await oauth.listUserGrants(memberId, cursor ? { cursor } : undefined);
    for (const g of page.items) {
      const meta = g.metadata as { connection?: string } | null;
      if (meta?.connection === connectionId) await oauth.revokeGrant(g.id, memberId);
    }
    cursor = page.cursor;
  } while (cursor);
}

/** FR-1402: registrations from one address in 10 minutes, and from everywhere in a day. */
export const REGISTER_LIMIT = 5;
export const REGISTER_DAY_LIMIT = 50;

/** FR-1402: count one client registration; the seconds to wait when it is refused, else null. */
export async function countRegistration(db: D1Database, ip: string): Promise<number | null> {
  const r = await reserveAttempt(db, [
    {
      key: `agent-register:ip:${networkOf(ip)}`,
      limit: REGISTER_LIMIT,
      windowMs: 10 * MINUTE_MS,
    },
    {
      key: 'agent-register:all',
      limit: REGISTER_DAY_LIMIT,
      windowMs: 24 * 60 * MINUTE_MS,
      shared: true,
    },
  ]);
  return r.locked ? Math.max(1, Math.ceil((r.until.getTime() - now().getTime()) / 1000)) : null;
}
