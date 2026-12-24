-- 015-emergency (D-041): one row per save, never deleted; the latest version is the current one.
-- IF NOT EXISTS: 0014_as_needed_emergency.sql (branch care-extras, never merged) already made this
-- same, still empty, table on Dad's database and the test app's on 2026-12-10. That file's
-- care_item.is_prn and care_item_version.min_gap_min columns stay there unused.
CREATE TABLE IF NOT EXISTS emergency_info (
  circle_id TEXT NOT NULL REFERENCES circle(id),
  version INTEGER NOT NULL,
  data TEXT NOT NULL,            -- JSON {dob, allergies, conditions, notes, contacts}
  saved_at TEXT NOT NULL,        -- UTC ISO
  saved_by TEXT NOT NULL REFERENCES member(id),
  PRIMARY KEY (circle_id, version)
);
CREATE TRIGGER IF NOT EXISTS emergency_info_no_delete BEFORE DELETE ON emergency_info
BEGIN
  SELECT RAISE(ABORT, 'emergency_info is never deleted');
END;
