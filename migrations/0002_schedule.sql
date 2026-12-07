-- 002-schedule: care items with append-only versions (CON-102).
CREATE TABLE care_item (
  id TEXT PRIMARY KEY,
  circle_id TEXT NOT NULL REFERENCES circle(id),
  kind TEXT NOT NULL CHECK (kind IN ('insulin', 'medicine', 'bp')),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES member(id),
  stopped_at TEXT
);
CREATE INDEX care_item_circle ON care_item (circle_id);

CREATE TABLE care_item_version (
  item_id TEXT NOT NULL REFERENCES care_item(id),
  version INTEGER NOT NULL,
  name TEXT NOT NULL,
  dose_text TEXT,
  usual_by TEXT,
  times TEXT NOT NULL,            -- JSON array of "HH:MM", sorted and distinct; [] for a stop
  effective_from TEXT NOT NULL,   -- UTC ISO
  changed_by TEXT NOT NULL REFERENCES member(id),
  change TEXT NOT NULL CHECK (change IN ('add', 'edit', 'stop')),
  PRIMARY KEY (item_id, version)  -- two writers on the same version collide (FR-111)
);
CREATE INDEX care_item_version_recent ON care_item_version (effective_from DESC);

-- Versions are history: never rewritten (CON-102).
CREATE TRIGGER care_item_version_no_update BEFORE UPDATE ON care_item_version
BEGIN
  SELECT RAISE(ABORT, 'care_item_version is append-only');
END;
CREATE TRIGGER care_item_version_no_delete BEFORE DELETE ON care_item_version
BEGIN
  SELECT RAISE(ABORT, 'care_item_version is append-only');
END;
