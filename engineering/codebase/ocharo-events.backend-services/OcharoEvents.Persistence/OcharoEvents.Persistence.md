# OcharoEvents.Persistence

*Last updated: 2026-11-22*

The service's place in schema `ocharo_events` of the product database (PostgreSQL): the embedded `ocharo_events`
migration set (`Migrations/NNN-name/{Apply,Rollback}.sql`), the Data Protection key ring table
(`PostgresXmlRepository`), each person's saved Events filters (`Preferences/Repositories/UserEventsFiltersRepository`, table
`user_events_filters`) and `OcharoEventsDbContext`, which maps no table and serves the readiness check. Event rows live in
WoW2 Events, never here.

Both tables are reached as the key ring reaches its own: hand-written SQL over the shared `NpgsqlDataSource`, no EF mapping,
so the context stays the readiness probe's handle and a save is one `INSERT … ON CONFLICT (user_id, organization_id) DO
UPDATE` (the last write wins). `user_events_filters` holds one row per person (`user_id`, the Identity `sub`) and organization
(`organization_id`): `filters` (`jsonb`, the five lists written with the SDK's stored-JSON preset,
`StoredJsonConstants.Default`) and `updated_at_utc`. A stored document that no longer reads as filters throws; it is never
taken for "nothing saved". The repository implements the `IUserEventsFiltersRepository` contract of `Application`.
