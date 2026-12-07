-- 004-measurements: BP readings and urine volumes. Removed entries stay (soft remove).
CREATE TABLE measurement (
  id TEXT PRIMARY KEY,
  circle_id TEXT NOT NULL REFERENCES circle(id),
  kind TEXT NOT NULL CHECK (kind IN ('bp', 'urine')),
  systolic INTEGER,
  diastolic INTEGER,
  pulse INTEGER,
  volume_ml INTEGER,
  taken_at TEXT NOT NULL,        -- UTC ISO
  care_date TEXT NOT NULL,       -- YYYY-MM-DD in Dad's zone (D-016: midnight to midnight)
  recorded_by TEXT NOT NULL REFERENCES member(id),
  recorded_at TEXT NOT NULL,
  removed_at TEXT,
  removed_by TEXT REFERENCES member(id),
  CHECK ((kind = 'bp' AND systolic IS NOT NULL AND diastolic IS NOT NULL AND volume_ml IS NULL)
      OR (kind = 'urine' AND volume_ml IS NOT NULL AND systolic IS NULL))
);
CREATE INDEX measurement_day ON measurement (circle_id, care_date);
CREATE TRIGGER measurement_no_delete BEFORE DELETE ON measurement
BEGIN
  SELECT RAISE(ABORT, 'measurement is never deleted');
END;

ALTER TABLE dose_record ADD COLUMN measurement_id TEXT REFERENCES measurement(id);
