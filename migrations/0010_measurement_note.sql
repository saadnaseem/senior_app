-- 004 FR-320 (improvements IMP-021): an optional note on a BP reading or a urine entry, like the
-- note on an "Other" entry (012 FR-1105). Additive only; existing rows have no note.
ALTER TABLE measurement ADD COLUMN note TEXT;
