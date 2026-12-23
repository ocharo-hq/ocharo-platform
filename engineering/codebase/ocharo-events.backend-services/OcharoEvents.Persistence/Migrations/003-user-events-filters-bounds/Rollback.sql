-- 003-user-events-filters-bounds — removes both bounds; every saved filter is kept.

ALTER TABLE {{schema}}.user_events_filters
    DROP CONSTRAINT IF EXISTS ck_user_events_filters_filters_object,
    ALTER COLUMN user_id TYPE TEXT;
