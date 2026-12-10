# Migrations

*Last updated: 2026-11-22*

The `ocharo_events` migration set, bespoke SQL embedded in the assembly: one `NNN-name/` folder per migration with
`Apply.sql` and `Rollback.sql`, `{{schema}}` standing for `ocharo_events`. Applied migrations never change; a new one gets
the next number.

- `001-baseline` creates the Data Protection key ring table.
- `002-user-events-filters` creates `user_events_filters`: `user_id text`, `organization_id uuid`, `filters jsonb`,
  `updated_at_utc timestamptz`, all not null, primary key `(user_id, organization_id)`; its `Rollback.sql` drops the table, so
  every saved filter is lost.
