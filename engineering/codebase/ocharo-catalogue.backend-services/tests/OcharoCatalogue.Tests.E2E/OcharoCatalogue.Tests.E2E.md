# OcharoCatalogue.Tests.E2E

*Last updated: 2026-12-23*

Whole HTTP flows through the real host:

- Host: `CatalogueAccessTests` (sign-in, organization and permission checks, media access, headers, boot refusals),
  `CatalogueWireContractTests`, `ProblemDetailsContractTests`, `RuntimeConfigTests`, `SystemStatusTests`,
  `SettingsFilesTests`.
- Products, collections and settings: `CatalogueApiTests` (seeding, revision-checked edits, uploads, import),
  `ProductInputWireTests` (bodies no screen sends), `CollectionSettingsWireTests` (delete at a revision, refused text),
  `UnreadableTextTests` (half an emoji, a NUL, text cut to a length), `PublicFeedImageTests` (sizes and previews),
  `ProductRowTests` (the 10+ price of a list row, the names of a stock row).
- Designs and editions: `CatalogueDesignApiTests`, `DesignRequestTests` (requests that must answer plainly),
  `DesignLifecycleTests` (restore, two languages, a lost file), `PublicEditionRouteTests` (own language, previews),
  `PublicationAddressTests` (who holds an address), `PagePreviewRouteTests` (a kept preview, a full queue),
  `ReleaseUploadMemoryTests` (what a large preparation allocates; it runs alone, over a socket).
- Images: `FilesMediaRouteTests` (the media route on WoD Files), `MediaContentRouteTests` (the member-only bytes route
  and entity tags).
- `LegacySqliteImportVerbTests`: the 503 gate and `import-sqlite` over the host's services, ending on the published
  `wave1-check` edition and its PDF.

Prerequisites: the .NET 11 SDK and Docker. `CatalogueTestDatabase` starts one PostgreSQL 18 container per run and gives
each host a fresh database copied from a template the host's own sets were applied to, plus a temp blob folder; sign-in
is `CatalogueSignIn`, a stand-in for the Identity BFF cookie scheme driven by the `X-Test-Person` header, so no call
reaches Identity or Files. Run `dotnet test tests/OcharoCatalogue.Tests.E2E` from the backend solution directory.

`Harness/` holds the shared hosts, test database, sign-in and mediator wrappers; the Files stand-ins (`TestFiles`, and
`MeteredFiles`, which also reads bytes back, loses files and counts calls); `RecordedCalls`, which names the calls a
service makes; the published editions (`PublishedEditionFixture`, `ReleaseSeeder`); and the writer of a retired SQLite
store (`LegacyCatalogueStore`).
