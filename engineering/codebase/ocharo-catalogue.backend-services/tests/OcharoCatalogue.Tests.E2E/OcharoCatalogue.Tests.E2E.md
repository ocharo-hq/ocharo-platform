# OcharoCatalogue.Tests.E2E

*Last updated: 2026-12-23*

Whole HTTP flows through the real host:

- Host: `CatalogueAccessTests` (sign-in, organization and permission checks, media access, headers, boot refusals),
  `CatalogueWireContractTests`, `ProblemDetailsContractTests`, `RuntimeConfigTests`, `SystemStatusTests`,
  `SettingsFilesTests`, `PublicRequestLimitTests` (the limit per address, who never reaches it, a crowd of addresses).
- Products, collections and settings: `CatalogueApiTests` (seeding, revision-checked edits, uploads, import),
  `ProductInputWireTests` (bodies no screen sends), `CollectionSettingsWireTests` (delete at a revision, refused text),
  `UnreadableTextTests` (half an emoji, a NUL, text cut to a length), `PublicFeedImageTests` (sizes and previews),
  `ProductRowTests` (the 10+ price of a list row, the names of a stock row), `RowNameTests` (names in every language).
- Saves: `StaleSaveTests` (an older revision is told first), `ConflictReasonTests` (the code of each 409),
  `AuthorshipTests` (who saved, prepared, published and withdrew), `EarlierBuildAuthorshipTests` (nobody, after a build
  that names nobody), `DeletedCollectionTests` (who deleted a collection).
- Product releases: `ProductReleaseRouteTests` (changes, publish, withdraw, permissions), `ProductReleaseFeedTests` (the
  feed between two publishes, entity tags, no private fact), `ProductReleaseImageTests` (who reads an image, what keeps
  it), `ProductReleaseBootTests` (the first release and a restart), `RollbackReleaseTests` (the boot after a build
  without releases saved), `FeedReleaseTests` (the release the feed names, tied collections),
  `ProductReleaseActivationTests` (an older release put back, one whose content is gone), `ProductReleasePageTests` (the
  history a page at a time), `ProductReleaseExportTests`.
- Releases the host makes: `SystemReleaseApprovalTests` (all that earlier builds saved, or nothing new once a person
  saved), `ReleaseSequenceTests` (saves, publishes, put-backs and restarts in random order, held against the rule played
  by the test; the seed is in the name).
- Designs and editions: `CatalogueDesignApiTests`, `DesignRequestTests` (requests that must answer plainly),
  `DesignLifecycleTests` (restore, two languages, a lost file), `PublicEditionRouteTests` (own language, previews),
  `PublicationAddressTests` (who holds an address), `PagePreviewRouteTests` (a kept preview, a full queue),
  `EditionReviewTests` (an owner reads and publishes what an editor prepared), `RepublishedEditionTests` (an edition
  published again), `ReleaseDownloadTests` (ranges, `HEAD`, entity tags), `ReleaseDownloadMemoryTests` and `ReleaseUploadMemoryTests` (what a large file allocates; they run
  alone, over a socket).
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
service makes; the published editions (`PublishedEditionFixture`, `ReleaseSeeder`); the web app's calls and edits over
HTTP (`CatalogueHttp`, `CatalogueEdits`); what the build before product releases writes (`EarlierBuild`); one store with
a host after another (`RestartedStore`); and the writer of a retired SQLite store (`LegacyCatalogueStore`).
