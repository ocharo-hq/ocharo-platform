# Foundation HTTP and durable worker tests

*Last updated: 2026-12-23*

Run `dotnet test tests/BrandWorkspace.Tests.E2E` from the backend solution directory.
Docker must be available; the suite starts its own PostgreSQL 18 container through the SDK test fixture.
It checks JSON API fallbacks, `/health` readiness, the status version, cross-origin embedding of the public brand routes,
absence of API job processing, `migrate` verb repeatability, queue persistence through a PostgreSQL container restart,
worker host replacement, and idempotent receipts. `MediaRuntimeVerificationTests` run `media verify` through
`ServiceHost`, as the image build does.
`DeploymentHostTests` start Desk as a Production target: it refuses an unmigrated database without writing to it,
serves once the `migrate` verb ran, refuses drifted schema history, and applies forwarded headers only from the
configured ingress. `SchemaMigrationTests` take a `014` database with rows through `015`, stop it on a broken row, and
apply, roll back and apply every migration again. `SchemaMigrationLockTests` run `015` beside an open save or publish
and a stream of public reads, finish a stopped run and name each kind of broken row.
`SearchAndActivationMigrationTests` run `016` beside the serving release, and `DesignSlugFillTests` stop its fill at a
held design, go on from the committed batches and outlast the client's command limit.
`CommercePublicationTests` cover what a release serves and drops and which one is live, `PublicationRemovalTests` what a
publish refuses to take offline and approving several editions at once, `ReleaseWithdrawalTests` a withdrawal that meets
a deadlock, `SourcingFileStoreTests` and `SourcingDefectTests` supplier files and refused input, `LeftUploadTests` the
row or the released reference behind a file whose caller left or whose row was refused, `LeftBrandMediaTests` the same for
buyer editions and brand images, `StaleSaveTests` what a save over an older revision answers and who saved since,
`AnchoredPatternRequestTests` a trailing line break, and `PublicRateLimitSettingsTests` what a target may change about
the public limit. `WorkspaceListTests` cover list totals and design covers, `MediaThumbnailTests` thumbnails made from
stored bytes, and `ExportFileLookupTests` an export link answered without reading the ZIP.
`BootTests` start the API before its database, with a hanging and a failing WoD Files, cut the database under it and
drop tables from under `/health`. `HostSettingsTests` refuse invalid settings by name, pass `config check` over a
deploy's settings and read the log events. `WorkerHeartbeatTests` cover the heartbeat's cadence, staleness and pruning,
`PublicRateLimitTests` the limit of the public routes per IP and IPv6 network, `AccessProjectionTests` the projected name and email, and
`UploadLimitTests` a chunked body over a route's limit, on Kestrel.
`LocalRunTests` cover the SDK settings files and the local-run gating of the key ring.
Test hosts sign in through `DeskTestHost`, a stand-in for the Identity BFF cookie scheme driven by the `X-Test-Person` header;
no call reaches an Identity instance, and `AccessIdentityTests` cover the claims-based organization access.
`IdentityCutoverTests` migrate a fresh database through `013-identity-cutover`, and one a deployed v0.2.3 left at
`012-files` with rows in every retired sign-in table, as a deployed run; the retired tables go, people and their
records stay, and the reserved `011` is refused there. `ImportVerbTests` run `import events` and `import sourcing`
through `ServiceHost`: `--actor` resolves by Identity user id or email, and an unknown person or organization refuses.
`RuntimeConfigTests` serve the configured `OcharoApps:*` addresses anonymously and `no-store`, and drop malformed ones.
`FilesMediaTests` run Desk on WoD Files through `TestFiles`, an in-memory broker set: each media kind lands once, routes
redirect or answer bytes, rows stored before Files read their bytes until the backfill after a start, and an
unreachable Files spares the boot.
No shared development database is changed. The suite does not contact social providers.
