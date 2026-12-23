# OcharoCatalogue.Persistence

*Last updated: 2026-12-23*

The PostgreSQL store in schema `catalogue` of the product database (`ocharo_{env}`): the `catalogue` migration set
(`Migrations/001-baseline`, bespoke SQL, advisory lock `8278001`), the `OcharoCatalogueDbContext` that maps it, the
repositories, the Data Protection key ring table (`PostgresXmlRepository`) and the one-time import of the retired SQLite
store (`Import/`).

## Writes

- Most writes run read committed: an update locks the row it replaces and checks its expected revision, so a save of
  one item does not refuse a save of another.
- A product write that sets a garment type takes advisory lock `8278002` shared, and a settings save takes it
  exclusively, so neither misses the other's change.
- Publish, withdraw, and a design's archive and restore run serializable.
- A write PostgreSQL cannot finish beside another (serialization failure, deadlock, lock not available) maps to the
  busy conflict (`PostgresBusyExceptionMappingRule`).

## Reads

- Lists read only what they show: the design gallery and the published editions take their fields out of the stored
  documents in SQL, and revision and release lists read columns alone.
- Document columns are `text`, so such a query casts to `jsonb`. A design saved before its validator refused a number
  `jsonb` cannot hold is read outside SQL, so it never stops the gallery. A release may hold an escaped NUL from a
  product's text, which its query drops before the cast.
- PostgreSQL text holds no NUL, so a filter or an id with one matches nothing and never reaches a query.
