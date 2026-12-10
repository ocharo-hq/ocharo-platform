-- 002-user-events-filters — drops the saved filters. Every person's saved Events filters are lost (the page shows its
-- defaults again); run only locally or by the guarded `rollback` verb.

DROP TABLE IF EXISTS {{schema}}.user_events_filters;
