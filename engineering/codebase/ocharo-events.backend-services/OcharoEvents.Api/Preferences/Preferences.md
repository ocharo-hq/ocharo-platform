# Preferences

*Last updated: 2026-12-23*

Each person's saved Events filters (developer, 2026-11-22: "these filters must be saved in db per user so that all devices can
show the same filter"): `EventsFiltersController` serves `api/organizations/{organizationId}/me/events-filters`, so the filters a
person chooses on the Events page are kept in the database and every device of that person shows the same ones. The page reads
them once when it opens with no filters in its address and writes them after each change. The service stores no event data,
only this preference, in `ocharo_events.user_events_filters` (migrations `002-user-events-filters`,
`003-user-events-filters-bounds` and `004-user-events-filters-revision`).

| Method | Answer |
|---|---|
| GET | 200 `{ "data": { "filters": { "regions": […], "kinds": […], "stages": […], "cities": […], "sources": […] }, "updatedAtUtc": "2026-11-22T09:15:30.123Z" }, "revision": 3 }`, or 200 `{ "data": null, "revision": 0 }` when the person has nothing saved for the organization (never 404) |
| PUT | replaces the saved set with the body `{ "filters": { … }, "expectedRevision": 3 }` and answers 200 as `GET` does; 409 when the stored revision is another |
| DELETE | 204; deleting nothing is 204 too |

- Access: the signed-in person (`sub`) within the session's own organization, by the organization filter the Events routes use
  (the session's organization equals the route's and holds `events:read`, else 404; no session 401). A person reads and writes
  only their own row, so no permission beyond `events:read` is needed: a viewer saves filters too. Unsafe requests carry
  `X-Csrf-Token`. Every answer is `Cache-Control: no-store` (the organization routes' pipeline), and none reaches WoD Events.
- Revision: `revision` counts the saves of the row, 1 for the first, 0 while there is none. A save with `expectedRevision`
  is applied only while the row stands at it (0: only while there is no row), in one statement, so of many saves over one
  revision one lands. A stale one stores nothing and answers 409 as a problem that also carries the current `data` and
  `revision`. A body without `expectedRevision` replaces the set whatever is stored, and still counts, so an older save
  that arrives after it is refused; that is the save of a tab being left. A release that knows no revision keeps saving
  while this one rolls out; its saves do not count.
- Body: strict UTF-8 JSON, with or without a byte order mark, read here and checked by `EventsFiltersParser`; only `filters`
  and `expectedRevision` (a whole number of 0 or more) at the top, and in `filters` only the five keys above. A missing key
  is an empty list. Each list holds at most 50 values (counted
  as sent), each trimmed, with no control character; duplicates (exact, so case counts) are dropped, the first kept. A value
  is as long as WoD Events holds one of its kind:

  | List | Characters once trimmed |
  |---|---|
  | `regions`, `kinds`, `stages` | 1 to 64 |
  | `cities`, `sources` | 1 to 200 |
  | `sources` starting with `@` (a channel such as `@instagram:name`) | 1 to 211 |

- Size: at most 184,996 bytes, which holds every list full at its limit with each character escaped. The body is read only
  as far as it takes to tell that it is over.
- Refusals: an unknown or repeated key, a missing or non-object `filters`, a wrong type (a list that is no array, a value
  that is no string, a `null`), invalid JSON and a body over the limit answer 400 as a problem whose message starts with the
  field (`filters.cities[1]: a string is required.`), like the mirror's other 400s, and store nothing. An all-empty `filters`
  is stored as given and read back.
- Wire: `updatedAtUtc` is the instant of the last save, an ISO 8601 UTC instant to the millisecond; the `PUT` answer and the next
  `GET` agree. The envelope is `SavedEventsFiltersEnvelopeDto`, not the SDK's success envelope, which leaves a null payload out
  of the body, so `{ "data": null, "revision": 0 }` keeps its `data` key. Values are stored as the page sent them: the service gives no
  meaning to a region, kind, stage, city or source, and a value the feed no longer knows is the page's to drop.
- Layout: `Controllers/` (`EventsFiltersController`), `Models/` (the `…Dto` projections and the envelope) and `Mappers/`
  (`SavedEventsFiltersMapper`); the parser and the service are in `Infrastructure/Preferences`, the models and the repository
  contract in `Application/Preferences`, the repository (`PostgresUserEventsFiltersRepository`) in `Persistence/Preferences`.
