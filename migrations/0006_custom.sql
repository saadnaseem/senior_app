-- 012-custom: "Other" items with an optional unit, and their entries.
-- Only additions: rebuilding care_item or measurement to change their CHECKs would break the
-- foreign keys that point at them. A custom item is stored with kind 'medicine' (it reminds
-- like one) and is_custom = 1; the app reads it back as kind 'custom'.
ALTER TABLE care_item ADD COLUMN is_custom INTEGER NOT NULL DEFAULT 0;

-- null = no unit: entries are just "Done".
ALTER TABLE care_item_version ADD COLUMN unit TEXT;

-- Entries for custom items. Never deleted: remove sets removed_at (like measurement).
CREATE TABLE custom_entry (
  id TEXT PRIMARY KEY,
  circle_id TEXT NOT NULL REFERENCES circle(id),
  item_id TEXT NOT NULL REFERENCES care_item(id),
  value REAL,                    -- null for a Done entry
  unit TEXT,                     -- copied from the item when saved (FR-1107)
  note TEXT,
  taken_at TEXT NOT NULL,        -- UTC ISO
  care_date TEXT NOT NULL,       -- YYYY-MM-DD in Dad's zone
  recorded_by TEXT NOT NULL REFERENCES member(id),
  recorded_at TEXT NOT NULL,
  removed_at TEXT,
  removed_by TEXT REFERENCES member(id)
);
CREATE INDEX custom_entry_day ON custom_entry (circle_id, care_date);
CREATE INDEX custom_entry_item ON custom_entry (item_id, taken_at);
CREATE TRIGGER custom_entry_no_delete BEFORE DELETE ON custom_entry
BEGIN
  SELECT RAISE(ABORT, 'custom_entry is never deleted');
END;

-- A scheduled custom dose completed with an entry (like measurement_id for BP checks).
ALTER TABLE dose_record ADD COLUMN entry_id TEXT REFERENCES custom_entry(id);
