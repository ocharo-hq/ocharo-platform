-- @contract since=v0.3
-- 003-user-events-filters-bounds — bounds the saved filters' columns to what the service writes.
--
-- `user_id` is the Identity subject, which OpenID Connect holds to 255 characters; `filters` is always a JSON object.

ALTER TABLE {{schema}}.user_events_filters
    ALTER COLUMN user_id TYPE VARCHAR(255),
    DROP CONSTRAINT IF EXISTS ck_user_events_filters_filters_object,
    ADD CONSTRAINT ck_user_events_filters_filters_object CHECK (jsonb_typeof(filters) = 'object');
