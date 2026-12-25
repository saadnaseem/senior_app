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
  /** 004 FR-340 (D-026): null when the family set no limit. */
  bp_alert_systolic: number | null;
  bp_alert_diastolic: number | null;
  /** 006 FR-506 (D-030): local hour of the evening summary; null = off. */
  summary_hour: number | null;
  /** 006 FR-506: the care date whose summary went out. */
  summary_sent_date: string | null;
  /** 005 NFR-403: when the last reminder sweep finished; null = none has run. */
  last_sweep_at: string | null;
  /** 014 FR-1401: 1 when an admin turned AI assistants on. */
  agents_enabled: number;
  /** 017 FR-1701: 1 = members can speak readings. */
  speech_enabled: number;
  /** 019 FR-1901: 1 = Companion is on. */
  companion_enabled: number;
  /** 019 FR-1930. */
  emergency_number: string | null;
  /** 004 FR-352: the urine sheet's quick amounts as a JSON list; null = the defaults. */
  urine_amounts: string | null;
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
  /** 018: the linked Google account (app_user.id). */
  user_id: string | null;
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

export function isUniqueViolation(err: unknown): boolean {
  return err instanceof Error && /UNIQUE constraint failed/i.test(err.message);
}

/** 014 FR-1431: what `via` holds for an entry an assistant made: its client's name after this. */
export const AGENT_VIA = 'agent:';

/**
 * Who logged a reading, in SQL, for two aliases. 017 FR-1735: "Saad, by voice" for a spoken one.
 * 014 FR-1431: "Saad via Claude" for one an assistant made.
 */
export const byVoice = (entry: string, member: string) =>
  `${member}.name || CASE WHEN ${entry}.via = 'voice' THEN ', by voice'
     WHEN substr(${entry}.via, 1, ${AGENT_VIA.length}) = '${AGENT_VIA}' THEN ' via ' || substr(${entry}.via, ${AGENT_VIA.length + 1})
     ELSE '' END`;
