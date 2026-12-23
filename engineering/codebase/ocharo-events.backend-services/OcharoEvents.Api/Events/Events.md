# Events

*Last updated: 2026-12-23*

The Events page's mirror of WoD Events (OE07): `EventsApiController` serves the `fe-events` kit's routes under
`api/organizations/{organizationId}/events-api/api/events/v1/…`, so the page's client reaches them with that prefix,
as the Telegram delivery page reaches the digest routes under `…/delivery`. Each route binds Events' own query
(`Models/TrackingQueryParameters`, `Models/EventQueryParameters`: lists as repeated keys, days `yyyy-MM-dd`, instants
ISO 8601 such as `2026-11-19T00:00:00Z`, enums by wire name) or body (`TrackingSpec`, `EventSpec`, `WorkflowSpec`), calls
one broker through `EventsApiService` and answers Events' model in the SDK envelope; no Ocharo wire, mapper or in-memory filter sits between the page and Events.

| Method | Route (after `…/events-api/api/events/v1`) | Needs |
|---|---|---|
| GET | `catalogs/{catalog}/tracking` (feed: stages, countries, kinds, cities, sources, `status`, `publishedSince`, text, from/to, `sort`, cursor, limit) | `events:read` |
| GET | `catalogs/{catalog}/tracking/facets` (the feed's own query; counts per chip) | `events:read` |
| GET | `catalogs/{catalog}/tracking/summary` (`today`, repeated `deadlineKinds`) | `events:read` |
| GET, PUT, DELETE | `catalogs/{catalog}/tracking/{eventId}` (`expectedRevision` on delete) | read; writes `events:track` |
| GET | `catalogs/{catalog}/tracking/{eventId}/history` | `events:read` |
| GET | `catalogs/{catalog}/events/{id}` | `events:read` |
| GET | `catalogs/{catalog}/events/{id}/images/{index}` (302 to a signed Files URL of SCFD's stored copy, else to the image's own https `url`; no envelope) | `events:read` |
| POST | `catalogs/{catalog}/candidates` (published at once in Ocharo's private catalog, OE03) | `events:track` |
| GET, PUT | `workflow` (the page reads it; the deploy writes Ocharo's with Events' `workflow put --spec`, so no app caller of `PUT` remains and it stays for an admin's own edits) | read; write `events:admin` |
| GET | `catalogs/{catalog}/events.ics` (calendar file, no envelope) | `events:read` |
| GET | `catalogs/{catalog}/freshness` (`lastReceivedAtUtc`, `newestObservedAtUtc`, `failingSources` of the catalog's intake, E24) | `events:read` |

A catalog other than `Events:Catalog` answers 404 and an unconfigured Events 503 before any call; Events checks the
exchanged token's scopes and permissions again. Reads need `events:read` (the organization filter), tracking writes and
proposals `events:track` and the workflow write `events:admin`; a person without one answers 403 before Events. An Events
401, or a refused token exchange, answers 502 `ExternalRejected` with a warning (event `1001`); an exchange refused
with `invalid_grant` means a dead session and answers 401.

The image route serves SCFD's stored copy of an event's image from WoD Files (`EventImagesService`): it authorizes as the
event read does (the session's organization equals the route's and holds `events:read`, else 404; no session 401), reads
the event through the same Events broker, takes the file id from `facts.images[index].fileRef` and never one the browser
sends, and asks Files, by the read-only tenant key `Files:ApiKey` at `Files:BaseUrl`, for a 5-minute signed link, answered
as 302 with `Cache-Control: private, max-age=60` (the one organization route that is not `no-store`). It answers 404 for
an index out of range and an image with no `fileRef`. With Files unconfigured (neither setting set; one alone refuses the
boot), failing or slower than `Files:LinkTimeout` (5 s), it answers 302 to the image's own `url` instead, only when that is an absolute https link
without credentials (else 404), so a card keeps its source photo until the copy is served; the log keeps Files' error kind,
never its answer. The image's `url` stays the credit link.

A signed link is reused in memory for 3 minutes per organization, event and index, so a page of cards costs one Events read
and one Files call for each image once: with the browser's own minute, a link is followed within its five. The organization
filter and the catalog check run before the cache, and only signed links are kept, never a refusal or a source link.

The freshness read (E24) serves the page's own "Sources updated {time}" line, not a kit screen: the page calls the kit's
`getIntakeFreshness`, and the route makes one `IEventIntakeBroker.GetFreshnessAsync` call for the signed-in member, so
Events' member check (`events.read` and `events:read` in the catalog's owner organization) holds on the exchanged token;
another organization, or a person with no organization, reads 404 from Events as from this service, and the page shows
nothing then.

The feed's filters are Events' own (`TrackingQuery`): `kinds`, `cities`, `sources` (a source name such as `afisha`, or
`curated` for the events no intake source reported), `kind`, `city`, `status` (an event status's wire name),
`publishedSince` (an instant: ISO 8601 with a `T`, at most 40 characters, as Events' own route reads it) and `sort`
(`starts`, the default, `added`, `harvested` or `deadline`), each passed through as sent, a malformed day, instant or wire
name answering 400 here before Events. A cursor holds for the `sort` it came from: an old
offset cursor, a cursor from another order or a malformed one answers 400 from Events, and the mirror passes that 400 on
as it does any Events problem, never as a 500.

The facets read serves the feed's filter chips (UI06): `tracking/facets` binds the same query as the list and makes one
`IEventTrackingBroker.GetFacetsAsync` call for the signed-in member, so Events' member check and its catalog rule hold on
the exchanged token as they do for the list. It answers `{ total, countries, cities, kinds, stages, priorities, sources,
openDeadline: { before, count } }` in the SDK envelope, each facet counted by Events without its own selection over the
caller organization's tracking, so the page shows what picking a chip would list; the cursor, the limit and the sort play
no part. Authorization is the list's: the session's organization equals the route's and holds `events:read` (another
organization or a member without it reads 404, no session 401), and the mirror sets no caching or language header of its
own on either route.
