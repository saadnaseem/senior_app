-- 004 FR-352 (IMP-302): the family's own four quick amounts on the urine sheet.
-- NULL = the defaults (100, 200, 300, 400 mL); otherwise a JSON list of four whole numbers.
ALTER TABLE circle ADD COLUMN urine_amounts TEXT;

-- 004 FR-352: each change of a circle setting, for All activity. Rows are only added.
CREATE TABLE circle_setting_change (
  id TEXT PRIMARY KEY,
  circle_id TEXT NOT NULL REFERENCES circle(id),
  setting TEXT NOT NULL,          -- 'urine_amounts'
  was TEXT,                       -- the value before, as stored; NULL = the defaults
  now TEXT NOT NULL,              -- the value after
  changed_by TEXT NOT NULL REFERENCES member(id),
  changed_at TEXT NOT NULL        -- UTC ISO
);
CREATE INDEX circle_setting_change_at ON circle_setting_change (circle_id, changed_at);
