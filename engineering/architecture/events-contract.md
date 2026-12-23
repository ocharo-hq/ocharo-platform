# Events contract — the Events page on WoD Events

*Last updated: 2026-12-23*

## Increment

One feed of every event where Ocharo could show its products — national (Uzbekistan), Central Asia and
international — with dates, deadlines, how to take part, what it costs, and where Ocharo stands with
each one. WoD Events (`wow-two-sdk-beta.events`) owns the catalog `ocharo-fashion`, the organization's tracking and its
workflow; the Ocharo Events app is their Ocharo face ([events-app.md](../research/events-app.md)). It never applies,
registers or pays on Ocharo's behalf; Marketing later attaches campaign work to an event reference.

## Wire

Since OE07 (2026-11-19) the page reads WoD Events' own contract, unchanged: `EventModel`, `TrackedEventModel`,
`TrackingModel`, `TrackingSummaryModel` and `WorkflowModel`, rendered by `@wod-sdk-beta/fe-events`' kit. The app keeps
no record, mapper or decoder of its own, so a new fact Events carries reaches the page with a package re-pin, not an
edit here. The Desk-era record, its mapper, the full `PUT`, the `DELETE` and the 200-row in-memory list left with it.

## HTTP surface

Base: `/api/organizations/{organizationId}/events-api/api/events/v1` — Events' routes, mirrored under the organization
as the digest routes are under `…/delivery`. The organization must be the session's active one, with `events:read`;
anything else answers 404. Unsafe requests carry `X-Csrf-Token`. Answers are Events' `{ data }` envelope or a problem.

| Method | Path | Query / body | Needs |
|---|---|---|---|
| GET | `catalogs/{catalog}/tracking` | `stage`, repeated `stages` / `excludeStages`, repeated `countries` / `excludeCountries`, `includeUnknownCountry`, `kind`, repeated `kinds`, `city`, repeated `cities`, repeated `sources` (a source name or `curated`), `status`, `text`, `from`, `to`, `publishedSince`, `priority`, `trackedOnly`, `deadlineBefore`, `includeUndated`, `sort` (`starts`, `added`, `harvested`, `deadline`), `cursor`, `limit` | read |
| GET | `catalogs/{catalog}/tracking/facets` | the tracking list's filters; answers `total` and counts per country, city, kind, stage, priority, source and open deadline, each counted without its own selection | read |
| GET | `catalogs/{catalog}/tracking/summary` | `today`, repeated `deadlineKinds` | read |
| GET | `catalogs/{catalog}/tracking/{eventId}` | — | read |
| PUT | `catalogs/{catalog}/tracking/{eventId}` | `TrackingSpec` (`stage`, `priority`, `notes`, `fields`, `references`, `expectedRevision`) | `events:track` |
| DELETE | `catalogs/{catalog}/tracking/{eventId}` | `expectedRevision` | `events:track` |
| GET | `catalogs/{catalog}/tracking/{eventId}/history` | — | read |
| GET | `catalogs/{catalog}/events/{id}` | — | read |
| GET | `catalogs/{catalog}/events/{id}/images/{index}` | 302 to a short-lived signed WoD Files URL of SCFD's stored copy of `facts.images[index]`, else to the image's own https `url`; no body | read |
| POST | `catalogs/{catalog}/candidates` | `EventSpec` (`facts`) | `events:track` |
| GET | `catalogs/{catalog}/freshness` | —; answers `lastReceivedAtUtc`, `newestObservedAtUtc` and `failingSources`; the page no longer reads it | read |
| GET | `workflow` | — | read |
| PUT | `workflow` | `WorkflowSpec` | `events:admin` |
| GET | `catalogs/{catalog}/events.ics` | event filters (`from`, `kind`, `text`, `country`, `review`) | read |

- Every list filter, the cursor and the page size cross to Events as sent: one list request is one Events call, filtered
  and paged in Events' database.
- A catalog other than `Events:Catalog` (`ocharo-fashion`) answers 404, an unconfigured Events 503, before any call;
  Events checks the exchanged token's scope and permission again.
- Events refusing the service (its own 401, or a refused token exchange) answers 502 `ExternalRejected` with one
  warning, never 401. An exchange refused with `invalid_grant` means the person's session is dead and answers 401.
- `DELETE` of tracking requires `expectedRevision`: without it the mirror answers 400 before Events.
- `publishedSince` is an ISO 8601 instant with a `T`, at most 40 characters; anything else answers 400 before Events.
- The image route reads the event through Events, takes the file id from `facts.images[index].fileRef` (never one the
  browser sends) and asks WoD Files, by a read-only key of SCFD's tenant (`Files:BaseUrl`, `Files:ApiKey`), for a
  5-minute signed link, answered as 302 with `Cache-Control: private, max-age=60`. When Files is unconfigured, fails or
  answers late (5 s), the route answers 302 to the image's own `url` instead, only if that is an absolute https link without
  credentials (else 404), so a card keeps its source photo until the copy is served. 404 for an index out of range and an
  image with no `fileRef`. An image's `url` stays the source link that credits it; the page's client shows a copy by giving
  the kit this route as the image's address, and an image without a copy keeps the kit's own rendering (the source image,
  then the date tile).
- A member's proposal publishes at once: Ocharo's catalog is private to the organization (Events OE03), so the feed
  lists it with no review step. An event's facts change only through Events' review.

## Saved filters

Beside the mirror, the app keeps one preference of its own (developer, 2026-11-22: "these filters must be saved in db per user
so that all devices can show the same filter"): the Events filters a person chose, in `ocharo_events.user_events_filters`,
one row per person (`sub`) and organization. The service stores no event data. The page reads them once when it opens with no
filters in its address and writes them after each change. Base: `/api/organizations/{organizationId}/me/events-filters`;
the organization rule is the mirror's (the session's organization equals the route's and holds `events:read`, else 404; no
session 401); every answer is `no-store`; unsafe requests carry `X-Csrf-Token`.

| Method | Path | Body | Answer |
|---|---|---|---|
| GET | `me/events-filters` | — | 200 `{ "data": { "filters": { "regions", "kinds", "stages", "cities", "sources" }, "updatedAtUtc" }, "revision": 3 }`, or 200 `{ "data": null, "revision": 0 }` when nothing is saved (never 404) |
| PUT | `me/events-filters` | `{ "filters": { … }, "expectedRevision": 3 }` | replaces the saved set; 200 as `GET`; 409 when the stored revision is another |
| DELETE | `me/events-filters` | — | 204, also when nothing is saved |

- Each of the five keys is a list of strings; a missing key is an empty list, and an all-empty `filters` is stored as given.
  A list holds at most 50 values, each trimmed, with no control character; duplicates are dropped in order.
- A value is 1 to 64 characters in `regions`, `kinds` and `stages`, 1 to 200 in `cities` and `sources`, and 1 to 211
  in a source starting with `@`.
- An unknown or repeated key, a wrong type, a body over 184,996 bytes or invalid JSON answers 400 as a problem naming
  the field, and stores nothing. A person reads and writes only their own row; `events:read` is the only permission
  needed.
- `revision` counts the saves of the person's row: 1 for the first, 0 while nothing is saved. `expectedRevision` is the
  revision the set was chosen over, 0 where none was stored; a stale one stores nothing and answers 409 as a problem that
  also carries the current `data` and `revision`.
- A body without `expectedRevision` replaces the set whatever is stored, and still counts, so a save made over an older
  revision that arrives after it is refused.
- After a 409 the page reads again and sends its choice on the new revision; a choice taken back to the set last answered
  yields to the server's. A failed save forgets that last answer, so the next choice is sent whatever it is.
- A choice kept back by an ended session or a failed save reads first, and yields when `revision` moved since the page
  last heard it.
- The save of a tab being left names no revision, and one already on its way under a revision is sent again without it;
  a choice kept back names the revision it was made over.
- The page names none to a service whose answers carry no `revision`, and after a 400 to a save that names one it sends
  that save once more without it, so the app and the service roll out and back in any order.

## Ocharo's configuration of the kit

| Item | Value |
|---|---|
| Stages | `candidate` (open, the default: an untracked event reads as it) · `shortlisted` (open) · `applying`, `applied`, `confirmed` (active) · `attended` (won) · `skipped`, `rejected` (lost: out of the nearest deadlines) |
| Stage labels | en, uz and ru, from the app's interface messages |
| Custom fields | `participation` "How to take part" (≤ 2000), `cost` "Ocharo's cost" (≤ 500, unknown stays empty, never `0`), `sourceUrl` "Source link"; the tracking form is off, so the page shows none of these fields and a stage write keeps them |
| Workflow in Events | the deploy writes it from `deployment/events/ocharo-workflow.json` with Events' `workflow put --spec` (`deployment/deployment.md` § Events workflow); the page only reads it and shows Ocharo's labels from the spec for what the stored one lacks |
| Kinds | `runway` · `trade-fair` · `market` · `exhibition` · `competition` · `festival` · `conference` · `other`, labelled in en, uz and ru |
| Scopes | derived from the country: `national` "National" (UZ) · `central-asia` "Central Asia" (KZ, KG, TJ, TM) · `international` "International" (any other country, Afghanistan, Azerbaijan and Russia included); no country reads "Scope unknown" and no chip selects it. The feed's scope chips and the calendar's scope pills share these keys and labels (`ocharoRegions()`) |
| Calendar region | the filter card's Region pills (several at once; none chosen shows every event, those with no country included) narrow the loaded window's events in the browser by each event's country; each pill counts the window's drawn events; the address keeps `?regions=national&regions=central-asia` |
| Feed | skipped and rejected events stay out until the stage filter names them; a card's star adds it to Favorites; selected cards move to Favorites or are hidden (Skipped), with Undo |
| Deadlines | the five nearest `application` deadlines, untracked events included, cancelled and lost-stage events left out |
| Past, not closed | ended events in `shortlisted`, `applying`, `applied` or `confirmed`: one list call (`stages`, `to` = yesterday, `includeUndated=false`), kept when their last day has passed; Attended or Skipped is one tracking write at the revision read (OE12) |
| Proposal | off (developer, 2026-11-22); when on, "Propose an event" starts shortlisted, normal priority, with an application deadline and where it was found (`sourceUrl`) |
