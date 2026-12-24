-- 019: Companion, a voice AI Dad can talk to, and Get help. What is said is never stored: only when
-- a talk started and how long it was, and each alarm with its reason (FR-1940).
-- Independent of 0023 to 0025 (other work), so either can be applied first.
ALTER TABLE circle ADD COLUMN companion_enabled INTEGER NOT NULL DEFAULT 0; -- FR-1901
ALTER TABLE circle ADD COLUMN emergency_number TEXT; -- FR-1930, typed by an admin

CREATE TABLE companion_talk (
  id TEXT PRIMARY KEY,
  circle_id TEXT NOT NULL REFERENCES circle(id),
  member_id TEXT NOT NULL REFERENCES member(id),
  started_at TEXT NOT NULL,
  seconds INTEGER NOT NULL DEFAULT 0, -- kept up to date while it runs (NFR-1905)
  ended TEXT                          -- why; NULL = running, or cut off
);
CREATE INDEX companion_talk_day ON companion_talk (circle_id, started_at);

CREATE TABLE help_alarm (
  id TEXT PRIMARY KEY,
  circle_id TEXT NOT NULL REFERENCES circle(id),
  member_id TEXT NOT NULL REFERENCES member(id), -- whose phone it came from
  source TEXT NOT NULL,                          -- 'button', 'ai' or 'words'
  reason TEXT NOT NULL,
  raised_at TEXT NOT NULL,
  sends INTEGER NOT NULL DEFAULT 1,
  last_sent_at TEXT NOT NULL,
  reached INTEGER NOT NULL DEFAULT 0,            -- phones and groups the last send reached
  answered_by TEXT REFERENCES member(id),
  answered_at TEXT
);
-- One open alarm at a time: the button and the AI together make one, not two.
CREATE UNIQUE INDEX help_alarm_open ON help_alarm (circle_id) WHERE answered_at IS NULL;
