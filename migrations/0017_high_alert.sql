-- 002 FR-147 (IMP-287): the High-alert tick, copied on each version. 1 = on, 0 = off, NULL = nobody
-- set it: then an Insulin item, or a name that says insulin or an insulin brand, counts.
ALTER TABLE care_item_version ADD COLUMN high_alert INTEGER;
