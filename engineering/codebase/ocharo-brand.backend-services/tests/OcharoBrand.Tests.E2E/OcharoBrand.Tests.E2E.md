# OcharoBrand.Tests.E2E

*Last updated: 2026-12-23*

Whole HTTP flows through the real host: `AccessTests` (sign-in, organization and permission checks, CSRF, headers, boot
refusals), `BrandApiTests` (seed, publishing, appearances, identity edits, uploads, problem details),
`RuntimeConfigTests`, `SystemStatusTests`, `SettingsFilesTests` (SDK settings files, OpenAPI on a local run),
`FilesMediaTests` (Brand on WoD Files through `TestFiles`), `LegacySqliteImportVerbTests` (503 until `import-sqlite`
copies a retired store, then release 1 and the draft as before), `SessionStoreTests` (sessions and key ring survive a
restart), `WritePermissionTests` and `ApprovalPermissionTests` (each write route's declared permission, and what an editor
may not do), `AppearanceRevisionTests` (unknown, cancelled, stale and simultaneous saves), `BrandHistoryTests` (who did
what, pages of 50), `IdentityRulesTests` and `LogoUploadRulesTests` (refused input leaves nothing behind),
`PublicKitFeedTests` (what stays public, borrowed slots, consumers, stylesheet, preflight, `304`), `PublicKitCostTests`
(queries, Files links, `429`, a consumer that cannot be recorded), `PublicKitRateLimitTests` (an IPv6 /64 is one
visitor, an IPv4 address is alone), `AppearanceWindowTests` (a window judged to the microsecond),
`ImageLimitTests` (the size limits and the code that names them), `ImageFrameTests` (one complete frame),
`LogoCurrentSetRulesTests` (an unknown slot), `LogoQueryCostTests` (one read per upload and per override set) and
`SeedAndSettingsBootTests` (a seed or setting that stops the boot by name).

Prerequisites: the .NET 11 SDK and Docker. Each host gets a fresh PostgreSQL product database from
`OcharoBrand.Tests.Support`, a temp blob folder and legacy paths; sign-in is `BrandTestIdentity`, a stand-in for the
Identity BFF cookie scheme driven by the `X-Test-Person` header, so no call reaches Identity or Files. Run
`dotnet test tests/OcharoBrand.Tests.E2E` from the backend solution directory. `Harness/` holds the shared hosts,
identity and Files stand-in.
