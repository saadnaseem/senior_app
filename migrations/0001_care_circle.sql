-- 001-care-circle: circle, members, sessions, PIN attempt counters.
CREATE TABLE circle (
  id TEXT PRIMARY KEY,
  singleton INTEGER NOT NULL DEFAULT 1 UNIQUE CHECK (singleton = 1), -- CON-002: one circle per deployment
  recipient_name TEXT NOT NULL,
  time_zone TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  pin_salt TEXT NOT NULL,
  invite_token TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);

CREATE TABLE member (
  id TEXT PRIMARY KEY,
  circle_id TEXT NOT NULL REFERENCES circle(id),
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  last_seen_at TEXT,
  removed_at TEXT
);
CREATE UNIQUE INDEX member_active_name ON member (circle_id, name_key) WHERE removed_at IS NULL;

CREATE TABLE session (
  id_hash TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES member(id),
  created_at TEXT NOT NULL,
  last_used_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX session_member ON session (member_id);

CREATE TABLE pin_attempt (
  key TEXT PRIMARY KEY,
  failures INTEGER NOT NULL,
  window_start TEXT NOT NULL,
  locked_until TEXT
);
