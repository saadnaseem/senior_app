-- 001 FR-069 (IMP-268): the kind of phone that asks to sign in ("iPhone", "Android phone",
-- "Computer"), from its browser's own description. Null for older requests or an unknown one.
ALTER TABLE join_request ADD COLUMN device TEXT;
