-- 006 FR-506 to FR-509 (D-030): the evening summary to the Telegram group.
-- summary_hour: local hour in the recipient's zone (18-23); NULL = off. Default on at 9 PM.
-- summary_sent_date: the care date whose summary went out (or is being sent), so it goes once.
ALTER TABLE circle ADD COLUMN summary_hour INTEGER DEFAULT 21;
ALTER TABLE circle ADD COLUMN summary_sent_date TEXT;
