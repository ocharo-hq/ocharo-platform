# OcharoCatalogue.Tests.Integration

*Last updated: 2026-12-23*

Catalogue commands and queries through the host's mediator and stores, below HTTP:

- Products: `ProductServiceTests`, `ProductPublicationTests`, `ProductWriteRuleTests` (what a write keeps, resets and
  refuses), `ProductLimitTests` (a product stored past a bound), `ProductBulkUpdateTests` (all or none).
- Collections and settings: `CollectionInputTests`, `SettingsInputTests`, `HostSettingsCheckTests` (`config check`).
- Designs and releases: `CatalogueDesignTests` (designs, releases, PDF checks, public media), `CatalogueProjectionTests`
  (the gallery and editions lists), `StoredDesignTests` (a stored design today's rules refuse), `DesignImageMatchTests`
  (images and their products), `PagePreviewStoreTests` (decodes at once and per page), `FilesReleaseTests` and
  `FilesMediaStoreTests` (the stores on WoD Files).
- Product releases: `SystemProductReleaseTests` (the first one: made once by several boots, whole or not at all, never
  empty), `ProductReleaseRetentionTests` (which ones keep their content).
- Import and export: `ImportExportTests`, `WorkspaceImportRuleTests`, `JsonExportTests`.
- Storage: `PersistenceContractTests` (range writes, insert if absent, narrowed reads), `ConcurrentWriteTests` (two
  writes at once), `CatalogueReadCostTests` (which reads a question costs), `CatalogueMigrationSetTests` (each
  script's Apply and Rollback rerun and invert over stored rows, the release before it keeps writing, and the feed of a
  store filled before them stays),
  `LegacySqliteImportTests` (the one-time SQLite copy: verified copy and retire, dry run, refusal on a diverged row,
  rerun, a store made before Files).
- `CatalogueLogEventTests`: the publish, withdraw, import and file id events, and the count of what a boot left waiting.

Prerequisites: the .NET 11 SDK and Docker. `CatalogueHarness` gives each test a fresh PostgreSQL database (from
`CatalogueTestDatabase`'s migrated template) and a temp blob folder, wired like the host, with a `FakeTimeProvider` clock;
Files is an in-memory broker set. No network or Identity instance is used. Run
`dotnet test tests/OcharoCatalogue.Tests.Integration` from the backend solution directory. The harness is compiled from
`../OcharoCatalogue.Tests.E2E/Harness`.
