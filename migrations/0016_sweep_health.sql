-- 005 NFR-403 (IMP-239): when the last reminder sweep finished. NULL = no sweep has ever run.
-- A chart that exists when this is applied starts the clock now, so a deploy that breaks the
-- sweep is noticed after 5 minutes instead of looking like a new install.
ALTER TABLE circle ADD COLUMN last_sweep_at TEXT;
UPDATE circle SET last_sweep_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');

-- 005 NFR-404 (IMP-241): the sweep runs every minute, so none of its reads may scan a table that
-- grows with time. The last two serve Today's and Remove's lookups by entry.
CREATE INDEX alert_sent_time ON alert_sent (scheduled_at);
CREATE INDEX dose_snooze_time ON dose_snooze (circle_id, scheduled_at);
CREATE INDEX alert_mute_time ON alert_mute (scheduled_at);
CREATE INDEX dose_record_entry ON dose_record (entry_id) WHERE entry_id IS NOT NULL;
CREATE INDEX dose_record_measurement ON dose_record (measurement_id) WHERE measurement_id IS NOT NULL;

-- 007 FR-616 (IMP-244): alerts in a row this phone did not take; 0 again after one it took.
ALTER TABLE push_subscription ADD COLUMN fail_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE push_subscription ADD COLUMN last_error_at TEXT;
