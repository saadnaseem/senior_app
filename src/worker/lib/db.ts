export interface CircleRow {
  id: string;
  recipient_name: string;
  time_zone: string;
  pin_hash: string;
  pin_salt: string;
  invite_token: string;
  created_at: string;
  telegram_chat_id: string | null;
  telegram_chat_title: string | null;
  telegram_last_error: string | null;
  app_url: string | null;
}

export interface MemberRow {
  id: string;
  circle_id: string;
  name: string;
  name_key: string;
  is_admin: number;
  created_at: string;
  last_seen_at: string | null;
  removed_at: string | null;
}

export const MAX_MEMBERS = 20;

export function getCircle(db: D1Database) {
  return db.prepare('SELECT * FROM circle LIMIT 1').first<CircleRow>();
}

export function getCircleByInvite(db: D1Database, token: string) {
  return db.prepare('SELECT * FROM circle WHERE invite_token = ?').bind(token).first<CircleRow>();
}

export async function activeMembers(db: D1Database, circleId: string) {
  const { results } = await db
    .prepare(
      'SELECT * FROM member WHERE circle_id = ? AND removed_at IS NULL ORDER BY created_at, rowid',
    )
    .bind(circleId)
    .all<MemberRow>();
  return results;
}

export function activeMember(db: D1Database, circleId: string, id: string) {
  return db
    .prepare('SELECT * FROM member WHERE id = ? AND circle_id = ? AND removed_at IS NULL')
    .bind(id, circleId)
    .first<MemberRow>();
}

export async function adminCount(db: D1Database, circleId: string): Promise<number> {
  const row = await db
    .prepare(
      'SELECT COUNT(*) AS n FROM member WHERE circle_id = ? AND is_admin = 1 AND removed_at IS NULL',
    )
    .bind(circleId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

export function isUniqueViolation(err: unknown): boolean {
  return err instanceof Error && /UNIQUE constraint failed/i.test(err.message);
}
