-- 004-user-events-filters-revision — drops the count of saves; every saved filter is kept.

ALTER TABLE {{schema}}.user_events_filters
    DROP COLUMN IF EXISTS revision;
