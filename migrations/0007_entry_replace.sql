-- 004 FR-312 / FR-313 (improvements IMP-005): Undo after Remove, and Edit.
-- Both keep the old row (removed) and add a new one that points back at it, so the log keeps
-- every value ever saved. The unique index makes a second Undo or Edit of the same row fail.
ALTER TABLE measurement ADD COLUMN replaces TEXT REFERENCES measurement(id);
ALTER TABLE measurement ADD COLUMN replace_kind TEXT CHECK (replace_kind IN ('edit', 'undo'));
CREATE UNIQUE INDEX measurement_replaces ON measurement (replaces) WHERE replaces IS NOT NULL;

ALTER TABLE custom_entry ADD COLUMN replaces TEXT REFERENCES custom_entry(id);
ALTER TABLE custom_entry ADD COLUMN replace_kind TEXT CHECK (replace_kind IN ('edit', 'undo'));
CREATE UNIQUE INDEX custom_entry_replaces ON custom_entry (replaces) WHERE replaces IS NOT NULL;
