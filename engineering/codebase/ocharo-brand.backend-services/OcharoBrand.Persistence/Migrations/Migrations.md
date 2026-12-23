# Migrations

*Last updated: 2026-12-23*

The `brand` migration set, bespoke SQL embedded in the assembly: one `NNN-name/` folder per migration with `Apply.sql`
and `Rollback.sql`, `{{schema}}` standing for `brand`. Applied migrations never change; a new one gets the next number.

- `001-baseline` -- every table the SQLite store held and the key ring table
- `002-disclosure-actors-windows` -- who changed, published, scheduled and approved; when an image became public; an
  appearance's revision; bounds; and no two scheduled appearances over the same days. It stops before any change while two
  overlap, naming each pair: cancel or move one in Brand, then migrate again. A status other than `scheduled` or
  `cancelled` stops it too, by the rule `ck_appearances_status`. It is an expand: the release before it keeps running
