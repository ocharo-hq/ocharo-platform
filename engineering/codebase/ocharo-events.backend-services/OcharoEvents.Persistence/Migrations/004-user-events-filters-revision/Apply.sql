-- 004-user-events-filters-revision — counts each row's saves, so a save over an older set cannot replace a newer one.
--
-- A constant default rewrites no row, and the release still running keeps inserting and updating without the column.

ALTER TABLE {{schema}}.user_events_filters
    ADD COLUMN IF NOT EXISTS revision BIGINT NOT NULL DEFAULT 1;
