# OcharoEvents.Persistence

*Last updated: 2026-12-23*

The service's place in schema `ocharo_events` of the product database (PostgreSQL): the embedded `ocharo_events`
migration set (`Migrations/NNN-name/{Apply,Rollback}.sql`), the Data Protection key ring table
(`PostgresXmlRepository`), each person's saved Events filters (`Preferences/Repositories/PostgresUserEventsFiltersRepository`, table
`user_events_filters`) and `OcharoEventsDbContext`, which maps no table and serves the readiness check. Event rows live in
WoD Events, never here. `ConnectionStrings:Database` is filled per target by Wheelhouse.

Both tables are reached as the key ring reaches its own: hand-written SQL over the shared `NpgsqlDataSource`, no EF mapping,
so the context stays the readiness probe's handle and a save is one statement, so a compare and its write cannot part: a
save naming revision 0 inserts and does nothing on a conflict, one naming a revision updates the row standing at it, and one
naming none inserts or replaces. `user_events_filters` holds one row per person (`user_id`, the Identity `sub`) and
organization (`organization_id`): `filters` (`jsonb`, the five lists written with the SDK's stored-JSON preset,
`StoredJsonConstants.Default`), `updated_at_utc` and `revision`, raised by every save. A stored document that no longer reads as filters throws; it is never
taken for "nothing saved". The repository implements the `IUserEventsFiltersRepository` contract of `Application`. The key
manager calls `PostgresXmlRepository` synchronously and outside requests; a key already stored under its name is kept.
