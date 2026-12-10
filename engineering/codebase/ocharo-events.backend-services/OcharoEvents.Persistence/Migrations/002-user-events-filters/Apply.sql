-- 002-user-events-filters — each person's saved Events filters, one row per person and organization.
--
-- The Events page keeps the filters a person chose here, so every device of that person shows the same ones. The
-- service stores no event data, only this preference: `filters` is the five lists of the page's feed (regions, kinds,
-- stages, cities, sources) as a JSON document, replaced whole by each save (last write wins). `user_id` is the
-- Identity subject (`sub`), `organization_id` the session's organization.

CREATE TABLE IF NOT EXISTS {{schema}}.user_events_filters (
    user_id         TEXT        NOT NULL,
    organization_id UUID        NOT NULL,
    filters         JSONB       NOT NULL,
    updated_at_utc  TIMESTAMPTZ NOT NULL,

    CONSTRAINT pk_user_events_filters PRIMARY KEY (user_id, organization_id)
);
