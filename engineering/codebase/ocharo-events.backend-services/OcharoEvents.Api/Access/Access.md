# Access

*Last updated: 2026-12-23*

Organization access (events-app.md #4): the session's claims, the filter that admits a route's organization only to a
member holding `events:read` there (anything else answers 404, unauthenticated 401), and the problem writer middleware
uses. The resolved access also says whether the person holds `events:track` (propose and track) and `events:admin`
(the organization's Telegram delivery); these are the permissions of client 11's `events` namespace (events-app.md #4, #5),
and WoD Events checks them again on the exchanged token.

The filter runs ahead of the automatic model-state check, so another organization's path answers 404 whatever body it
carries, and another organization's events are never disclosed.

## Sessions

Sign-in is Ocharo's Identity instance through the BFF (section `Identity:Client`), with default deny (events-app.md #2, #4).
Sessions and the key ring that encrypts their cookies live in the product database, so a restart or deploy keeps everyone
signed in: the BFF keeps sessions in the be sdk's PostgreSQL cache in schema `ocharo_events_cache` (apart from Desk's
`cache`, Brand's `brand_cache` and Catalogue's `catalogue_cache`; its set migrates beside the service's own), and the key
ring is `ocharo_events.data_protection_keys`. The session and organization routes answer over HTTPS only and `no-store`,
unless a route states its own `Cache-Control` (the event image redirect).
