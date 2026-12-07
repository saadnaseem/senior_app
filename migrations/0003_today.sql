-- 003-today: what happened to each dose. Never deleted; undo sets undone_at (CON-202).
CREATE TABLE dose_record (
  id TEXT PRIMARY KEY,
  circle_id TEXT NOT NULL REFERENCES circle(id),
  item_id TEXT NOT NULL REFERENCES care_item(id),
  scheduled_at TEXT NOT NULL,      -- UTC ISO of the dose
  care_date TEXT NOT NULL,         -- YYYY-MM-DD in Dad's zone
  status TEXT NOT NULL CHECK (status IN ('given', 'skipped')),
  reason TEXT,
  given_at TEXT,                   -- UTC ISO, for given doses
  recorded_by TEXT NOT NULL REFERENCES member(id),
  recorded_at TEXT NOT NULL,
  undone_at TEXT,
  undone_by TEXT REFERENCES member(id)
);
-- One live record per dose (FR-206).
CREATE UNIQUE INDEX dose_record_live ON dose_record (item_id, scheduled_at) WHERE undone_at IS NULL;
CREATE INDEX dose_record_day ON dose_record (circle_id, care_date);

CREATE TRIGGER dose_record_no_delete BEFORE DELETE ON dose_record
BEGIN
  SELECT RAISE(ABORT, 'dose_record is never deleted');
END;

-- 002 FR-110 revision: a change can start tomorrow, so record when it was saved separately.
ALTER TABLE care_item_version ADD COLUMN saved_at TEXT;
