# OcharoEvents.Tests.E2E

*Last updated: 2026-12-23*

Whole HTTP flows through the real host: `EventsApiRouteTests` (the Events page's mirror of WoD Events, OE07: one
Events call per list with the kit's filters and cursor, summary kinds, tracking writes and history, proposals, the
workflow and the calendar file passed through, the feed's `cities`, `kinds`, `sources`, `status`, `publishedSince` and
`sort` passed through, the tracking facets read (UI06: one Events call with the feed's query, each facet counted without its own
selection by the harness's fake, 404, 401 and 400 refusals, an Events 400 for an old cursor reaching the page as 400), and a member's
freshness read of the catalog's intake (E24: one Events call, Events' 404 reaching the page); 403 for a viewer's write and an editor's workflow write, 404 for another
catalog or organization, 400 for a malformed filter, all before Events; Events' refusal reaching the page; the client
wiring; 503 in a local run without Events), `AccessTests` (401 without a session, 404 for another organization's path or
a member without `events:read` (the freshness and facets reads included), 403 on writes without `events:track`, CSRF, uncached session routes),
`EventImageRouteTests` (the event image route: 302 to the signed Files URL of the copy the event named, with `private, max-age=60`; the file id from the event, never the browser; 404 for an index out of range and an image with no `fileRef`; 302 to the image's https source link when Files is unconfigured, refuses, is unreachable or times out, and 404 when that link is not https; 401 without a session; 404 for another organization, a member without `events:read` and another catalog; Events' refusal passed on),
`EventImageCacheTests` (a signed link reused per event and index for 3 minutes; a refusal and a source link never cached; the
access check still ahead of the cache), `EventsAccessRefusedTests` (refused access answers 502 with one
warning per operation), `Wire/` (the real Events client against a stubbed Events and token endpoint: every call's
method, path, query, body and token, one exchange per person, a refused exchange as 502 and an `invalid_grant` one as
401, and each upstream status as the page reads it), `SettingsStartupTests` (a broken or
unknown `Events`, `Files` or `OcharoApps` setting refuses a deployed boot), `DigestDeleteTests`, `EventsFiltersBoundsTests`
(fifty names at Events' limits), `EventsFiltersMigrationTests` (migration 003 both ways, twice),
`EventsFiltersRevisionTests` (the revision read and written: a stale save answers 409 with the current set, a late save
after one naming none is refused, one of many saves over a revision lands, a revision that is no whole number is 400),
`EventsFiltersRevisionMigrationTests` (migration 004 both ways, twice, and the running release's save under it),
`EventsFiltersRouteTests` (a person's saved Events filters, `…/me/events-filters`: nothing saved reads `{"data":null,"revision":0}`, a save is read back as answered, a missing key and an empty set, a second person sees none and their own save and delete leave the first's row, a second save replaces the whole set, delete of something and of nothing is 204, 401 without a session, 404 for another organization or a member without `events:read`, a viewer saves their own, 400 problems for an unknown key, a wrong type, 51 values, 65 characters, a control character, invalid JSON and a body over the limit sized or chunked with the saved set kept, a missing CSRF token, `no-store` on every answer, and the row in `ocharo_events.user_events_filters` read by a restarted host),
`TelegramDeliveryRouteTests`, `RuntimeConfigTests` (`OCHARO_EVENTS_URL`), `SystemStatusTests`, `SessionStoreTests`
(sessions and key ring survive a restart) and `StartupTests` (a deployed host refuses to boot without `Events:BaseUrl` or
its database).

Prerequisites: the .NET 11 SDK and Docker. Each host gets a fresh PostgreSQL product database from `Harness/EventsTestDatabase`
(one `postgres:18-alpine` container per run, Testcontainers), WoD Events is `Harness/RecordingEventsBrokers` (each call recorded, a canned answer; the facets read counts its fake `Tracked` events per stage, kind, city and country) `Harness/FakeDigestsBroker` and `Harness/FakeFileUrlsBroker` (WoD Files' signed URLs, each request recorded), and
sign-in is `Harness/EventsTestIdentity`, a stand-in for the Identity BFF cookie scheme driven by the `X-Test-Person`
header, with a session access token for `Wire/` to exchange, so no call reaches Identity or Events. Run `dotnet test tests/OcharoEvents.Tests.E2E` from the backend solution
directory.
