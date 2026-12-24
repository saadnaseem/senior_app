-- 014 FR-1401, FR-1405, FR-1434 (IMP-281): the "AI assistants can log" switch and who is connected.
ALTER TABLE circle ADD COLUMN agents_enabled INTEGER NOT NULL DEFAULT 0;

-- One row per connected assistant. The OAuth library keeps the tokens (hashed) in KV; this row is
-- what every call is checked against, because KV can lag.
CREATE TABLE agent_connection (
  id TEXT PRIMARY KEY,
  circle_id TEXT NOT NULL REFERENCES circle(id),
  member_id TEXT NOT NULL REFERENCES member(id),
  client_id TEXT NOT NULL,
  client_name TEXT NOT NULL,
  pin_salt TEXT NOT NULL, -- the circle's when it was connected: a new PIN ends the connection
  created_at TEXT NOT NULL,
  last_used_at TEXT,
  revoked_at TEXT,
  revoked_by TEXT REFERENCES member(id),
  window_start TEXT, -- FR-1434: the minute being counted, and the calls in it
  window_calls INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX agent_connection_member ON agent_connection (member_id);
