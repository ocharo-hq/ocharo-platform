-- 005-collection-save-time: when the save a collection's name belongs to happened. With `saved_by_revision` it tells one
-- named save from every other, also once an id was deleted and used again, when revisions start over.
-- Rows from before keep null, and the releases before it leave it as it is.

ALTER TABLE {{schema}}.collections ADD COLUMN IF NOT EXISTS saved_by_at timestamptz;
