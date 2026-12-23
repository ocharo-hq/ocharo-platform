# OcharoCatalogue.Persistence

*Last updated: 2026-12-23*

The PostgreSQL store in schema `catalogue` of the product database (`ocharo_{env}`): the `catalogue` migration set
(`Migrations/`, bespoke SQL, advisory lock `8278001`), the `OcharoCatalogueDbContext` that maps it, the repositories,
the Data Protection key ring table (`PostgresXmlRepository`) and the one-time import of the retired SQLite store
(`Import/`).

## Migrations

| Script | Adds | The release before it |
|---|---|---|
| `001-baseline` | the twelve tables of the first PostgreSQL store | - |
| `002-product-releases` | `product_releases` and the images each one shows | reads and writes neither table |
| `003-authorship` | nullable person columns, and why a catalogue release left products out | inserts them as null; updates a collection or the settings and leaves the name of the save before |
| `004-release-history` | the revision a collection's or the settings' name belongs to, deleted collections, an edition's first publication, and who and what made a product release | writes none of it, so its saves are told by the revision |
| `005-collection-save-time` | when the name of a collection was written | leaves the time of the save before |
| `006-collection-hidden-by-person` | whether that save left the collection unpublished | leaves the answer of the save before |

`003` holds each table for one short statement, and tells PostgreSQL to keep new release files uncompressed, so a
download reads any part of one. Files stored before stay as they are and are read the same way.

## Writes

- Most writes run read committed: an update locks the row it replaces and checks its expected revision, so a save of
  one item does not refuse a save of another.
- A product write that sets a garment type takes advisory lock `8278002` shared, and a settings save takes it
  exclusively, so neither misses the other's change.
- Publish, withdraw, and a design's archive and restore run serializable.
- A product release is published or withdrawn under advisory lock `8278003`, which each write takes before it reads the
  newest release, so two of them never act on the same one.
- The repositories name the caller's person on every revision and release. A product the host saves itself carries the
  name `Catalogue` and no subject, which tells it from a save of an earlier build; reads show no person for it.
- A collection and the settings keep `saved_by_revision` beside the name. A read shows the name only when that is the
  row's revision, so a row an earlier build saved since names nobody. A collection keeps `saved_by_at` too, since one
  made again under the same id counts from revision 1, and `is_hidden_by_person`, since it has no revision history.
- A deleted collection moves to `collection_deletions` in one transaction.
- `product_release_images` refuses to delete an image row that a kept release still names. The host's housekeeping
  empties `document` and frees the images of old releases
  ([Product releases](../OcharoCatalogue.Infrastructure/Catalogue/ProductReleases/ProductReleases.md)).
- A write PostgreSQL cannot finish beside another (serialization failure, deadlock, lock not available, a key taken
  meanwhile) maps to the busy conflict (`PostgresBusyExceptionMappingRule`).

## Reads

- Lists read only what they show: the design gallery and the published editions take their fields out of the stored
  documents in SQL, and revision and release lists read columns alone.
- Document columns are `text`, so such a query casts to `jsonb`. A design saved before its validator refused a number
  `jsonb` cannot hold is read outside SQL, so it never stops the gallery. A release may hold an escaped NUL from a
  product's text, which its query drops before the cast.
- A release file is read in 256 KiB pieces, one short query each (`ReleaseAssetStream`), so a slow reader holds neither
  the file in memory nor a connection.
- PostgreSQL text holds no NUL, so a filter or an id with one matches nothing and never reaches a query.
