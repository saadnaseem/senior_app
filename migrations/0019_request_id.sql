-- 004 FR-347 (IMP-247): one id per open reading sheet, so a save tried again after no answer is
-- one entry. Null for phones that send none, and for the new row of an Edit or an Undo.
ALTER TABLE measurement ADD COLUMN request_id TEXT;
CREATE UNIQUE INDEX measurement_request ON measurement (recorded_by, request_id) WHERE request_id IS NOT NULL;

ALTER TABLE custom_entry ADD COLUMN request_id TEXT;
CREATE UNIQUE INDEX custom_entry_request ON custom_entry (recorded_by, request_id) WHERE request_id IS NOT NULL;
