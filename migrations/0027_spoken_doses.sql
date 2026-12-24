-- 017 FR-1747: 'voice' for a dose marked with Speak, or NULL for a tap.
ALTER TABLE dose_record ADD COLUMN via TEXT;
