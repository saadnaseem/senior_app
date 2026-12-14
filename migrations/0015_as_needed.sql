-- 013 FR-1301 (D-031): limits for an as-needed medicine (a medicine whose version has no times).
-- NULL = no limit.
ALTER TABLE care_item_version ADD COLUMN gap_hours INTEGER;
ALTER TABLE care_item_version ADD COLUMN max_per_day INTEGER;
