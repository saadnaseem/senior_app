-- 017 (D-046): Speak. The recording and the words heard are never stored: only what is saved.
-- Numbered after the test app's 0016 to 0021 and independent of them, so either can be applied first.
ALTER TABLE circle ADD COLUMN speech_enabled INTEGER NOT NULL DEFAULT 0; -- FR-1701
ALTER TABLE measurement ADD COLUMN via TEXT;  -- FR-1735: 'voice', or NULL for typed
ALTER TABLE custom_entry ADD COLUMN via TEXT;

-- FR-1733: one row per Save, written with its entries, so a repeated Save adds nothing.
CREATE TABLE speech_save (
  member_id TEXT NOT NULL REFERENCES member(id),
  request_id TEXT NOT NULL,
  saved_at TEXT NOT NULL,
  PRIMARY KEY (member_id, request_id)
);

-- NFR-1704: recordings read in the current hour (member) or day (circle).
CREATE TABLE speech_use (
  key TEXT PRIMARY KEY,
  uses INTEGER NOT NULL,
  window_start TEXT NOT NULL
);
