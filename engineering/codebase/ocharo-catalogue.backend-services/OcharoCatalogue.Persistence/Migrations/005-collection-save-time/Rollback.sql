-- Drops when a collection's named save happened; the name and its revision stay.

ALTER TABLE {{schema}}.collections DROP COLUMN IF EXISTS saved_by_at;
