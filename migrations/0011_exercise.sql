-- 002 FR-136 (IMP-096): an Exercise item is an Other item (kind 'medicine', is_custom = 1, see
-- 0006) marked as exercise, so it keeps working like Other and shows its own kind tag.
ALTER TABLE care_item ADD COLUMN is_exercise INTEGER NOT NULL DEFAULT 0;
