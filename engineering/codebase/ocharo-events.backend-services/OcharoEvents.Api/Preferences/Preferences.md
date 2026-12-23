# Preferences

*Last updated: 2026-12-23*

Each person's saved Events filters (developer, 2026-11-22: "these filters must be saved in db per user so that all devices can
show the same filter"): `EventsFiltersController` serves `api/organizations/{organizationId}/me/events-filters`, so the filters a
person chooses on the Events page are kept in the database and every device of that person shows the same ones. The page reads
them once when it opens with no filters in its address and writes them after each change. The service stores no event data,
only this preference, in `ocharo_events.user_events_filters` (migrations `002-user-events-filters` and
`003-user-events-filters-bounds`).

| Method | Answer |
|---|---|
| GET | 200 `{ "data": { "filters": { "regions": […], "kinds": […], "stages": […], "cities": […], "sources": […] }, "updatedAtUtc": "2026-11-22T09:15:30.123Z" } }`, or 200 `{ "data": null }` when the person has nothing saved for the organization (never 404) |
| PUT | replaces the saved set (the last write wins) with the body `{ "filters": { … } }` and answers 200 as `GET` does |
| DELETE | 204; deleting nothing is 204 too |

- Access: the signed-in person (`sub`) within the session's own organization, by the organization filter the Events routes use
  (the session's organization equals the route's and holds `events:read`, else 404; no session 401). A person reads and writes
  only their own row, so no permission beyond `events:read` is needed: a viewer saves filters too. Unsafe requests carry
  `X-Csrf-Token`. Every answer is `Cache-Control: no-store` (the organization routes' pipeline), and none reaches WoD Events.
- Body: strict UTF-8 JSON, with or without a byte order mark, read here and checked by `EventsFiltersParser`; only `filters`
  at the top, and in it only the five keys above. A missing key is an empty list. Each list holds at most 50 values (counted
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
  of the body, so `{ "data": null }` keeps its `data` key. Values are stored as the page sent them: the service gives no
  meaning to a region, kind, stage, city or source, and a value the feed no longer knows is the page's to drop.
- Layout: `Controllers/` (`EventsFiltersController`), `Models/` (the `…Dto` projections and the envelope) and `Mappers/`
  (`SavedEventsFiltersMapper`); the parser and the service are in `Infrastructure/Preferences`, the models and the repository
  contract in `Application/Preferences`, the repository (`PostgresUserEventsFiltersRepository`) in `Persistence/Preferences`.
