-- 005 FR-409 / FR-410 (improvements IMP-024): record each alert stage's delivery outcome so a
-- failed send is retried by the next sweep instead of being counted as sent.
-- The row is still the claim (its primary key stops double sends); these columns say what happened.
ALTER TABLE alert_sent ADD COLUMN attempts INTEGER NOT NULL DEFAULT 1;
ALTER TABLE alert_sent ADD COLUMN delivered_at TEXT;
-- JSON list of channels still owed this stage ("telegram", "push:<subscription id>"); NULL = none.
ALTER TABLE alert_sent ADD COLUMN pending TEXT;
ALTER TABLE alert_sent ADD COLUMN last_error TEXT;
-- Rows written before this migration have no recorded outcome: treat them as delivered.
UPDATE alert_sent SET delivered_at = sent_at;
