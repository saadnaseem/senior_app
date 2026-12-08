-- 012 FR-1112 (improvements IMP-007): an Other item with a unit may set the lowest and highest
-- number it accepts, e.g. Blood sugar 20 to 600 mg/dL. JSON [min, max], either may be null;
-- null = no limits beyond the general ones. Copied on each version like the unit.
ALTER TABLE care_item_version ADD COLUMN value_range TEXT;
