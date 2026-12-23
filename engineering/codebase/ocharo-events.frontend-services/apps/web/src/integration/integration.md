# Integration

_Last updated: 2026-12-23_

Endpoint clients over the SDK transport.

- `common/IdentitySession`: Ocharo's Identity session at `/api/identity`, the SDK's BFF strategy with tab sync and the
  refresh before it expires. A signed-in session's first 401 expires it once; another person or organization drops every
  request and cached read the old one started, and the same person's refreshed session keeps them. `onPersonChange` tells
  when another one signs in at the tab, an expiry between them or not, and `holdTab` lets a caller ask whether it has.
  `lastSignedInUser` and `tabOwner` name who signed in last, also once that session has ended. `isSessionEnded` says
  one has, and `onSignInAgain` tells when the same person is back.
- `common/EventsClient`: a `fe-events` client over one of this app's mirrors of WoD Events, `/events-api` for the pages
  (OE07) and `/delivery` for the digest editor. Writes carry the CSRF token; a 401 or 403 reads the session again. A
  client made for one person sends nothing once another has signed in: its calls answer as cancelled.
- `common/RuntimeConfigApi`, `common/BuildIdentityApi`: the public settings and status, read without the session.
- `delivery/DigestsClient`: the digest editor's client.
- `events/SavedFiltersClient`: `GET` and `PUT` on `/api/organizations/{id}/me/events-filters`; `"data": null` means
  nothing is saved, `revision` is the stored one, `PUT` may name it as `expectedRevision`, a write outlives the tab it was
  made in, and no call throws. `isSessionRefusal` tells a refusal of the session from one of the filters.
