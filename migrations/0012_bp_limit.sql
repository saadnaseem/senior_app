-- 004 FR-340 (D-026, review finding 10): the family's own blood pressure alert limit.
-- NULL = no limit (the default): nothing is sent about reading values.
ALTER TABLE circle ADD COLUMN bp_alert_systolic INTEGER;
ALTER TABLE circle ADD COLUMN bp_alert_diastolic INTEGER;
