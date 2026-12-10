# Integration

_Last updated: 2026-11-22_

Endpoint clients over the SDK transport: the Identity BFF session, runtime settings, the API status, and the
`fe-events` client over this app's mirrors of WoW2 Events (`events/EventsClient`: the session's CSRF token on writes, the
session re-read after a 401 or 403), used for the feed (its list and its facets), the deadlines, the calendar (`/events-api`, OE07) and the digest editor (`delivery/`); and the person's saved filters (`events/SavedFiltersClient`: `GET`, `PUT` and `DELETE` on `/api/organizations/{id}/me/events-filters` over the fe sdk's API client, the session cookie and its CSRF token on a write; each call answers a result and never throws, a `{ "data": null }` meaning nothing is saved; the `DELETE` call stays, but nothing calls it: "Clear all" writes the empty set).
