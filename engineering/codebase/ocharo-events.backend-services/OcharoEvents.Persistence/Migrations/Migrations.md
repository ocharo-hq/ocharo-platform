# Migrations

*Last updated: 2026-12-23*

The `ocharo_events` migration set, bespoke SQL embedded in the assembly: one `NNN-name/` folder per migration with
`Apply.sql` and `Rollback.sql`, `{{schema}}` standing for `ocharo_events`. Applied migrations never change; a new one gets
the next number.

- `001-baseline` creates the Data Protection key ring table.
- `002-user-events-filters` creates `user_events_filters`: `user_id text`, `organization_id uuid`, `filters jsonb`,
  `updated_at_utc timestamptz`, all not null, primary key `(user_id, organization_id)`; its `Rollback.sql` drops the table, so
  every saved filter is lost.
- `003-user-events-filters-bounds` narrows `user_id` to `varchar(255)`, the longest OpenID Connect subject, and adds the
  `ck_user_events_filters_filters_object` check that `filters` is a JSON object; marked `-- @contract since=v0.3`. Its
  `Rollback.sql` returns `user_id` to `text` and drops the check, keeping every row.
- `004-user-events-filters-revision` adds `revision bigint not null default 1` to `user_events_filters`: the saves of the
  row so far. A constant default rewrites nothing, and the release running meanwhile keeps inserting and updating without
  naming the column, so it carries no `@contract` mark. Its `Rollback.sql` drops the column, keeping every row.
