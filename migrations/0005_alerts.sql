-- 005 reminders + escalation, 006 Telegram, 007 web push.
ALTER TABLE circle ADD COLUMN telegram_chat_id TEXT;
ALTER TABLE circle ADD COLUMN telegram_chat_title TEXT;
ALTER TABLE circle ADD COLUMN telegram_last_error TEXT;
ALTER TABLE circle ADD COLUMN app_url TEXT;  -- origin for links in alerts (cron has no request)

-- One row per alert stage sent for a dose; the primary key stops double sends.
CREATE TABLE alert_sent (
  item_id TEXT NOT NULL,
  scheduled_at TEXT NOT NULL,
  key TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  PRIMARY KEY (item_id, scheduled_at, key)
);

-- Snooze: alerts for this dose pause for everyone until `until` (D-015). Latest row wins.
CREATE TABLE dose_snooze (
  id TEXT PRIMARY KEY,
  circle_id TEXT NOT NULL REFERENCES circle(id),
  item_id TEXT NOT NULL REFERENCES care_item(id),
  scheduled_at TEXT NOT NULL,
  until TEXT NOT NULL,
  snoozed_by TEXT NOT NULL REFERENCES member(id),
  created_at TEXT NOT NULL
);
CREATE INDEX dose_snooze_dose ON dose_snooze (item_id, scheduled_at, created_at);

-- End: stops this dose's alarm on one member's phones only (D-015).
CREATE TABLE alert_mute (
  member_id TEXT NOT NULL REFERENCES member(id),
  item_id TEXT NOT NULL,
  scheduled_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (member_id, item_id, scheduled_at)
);

CREATE TABLE push_subscription (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES member(id),
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_ok_at TEXT
);
CREATE INDEX push_subscription_member ON push_subscription (member_id);
