# ocharo-events.backend-services

*Last updated: 2026-11-22*

Ocharo Events' backend (`research/events-app.md` #1–#9): one host serving the Events page's mirror of WoW2 Events
(OE07), the Identity BFF and the SPA built from `../ocharo-events.frontend-services/`. It keeps no event tables: WoW2 Events holds the catalog and each
organization's tracking, reached by the signed-in person's exchanged token. PostgreSQL holds the Data Protection key
ring and each person's saved Events filters (schema `ocharo_events`) and the BFF sessions (schema `ocharo_events_cache`).

It also keeps each person's Events filters (`Preferences/`): the filters a person chose on the Events page are saved per
person and organization in `ocharo_events.user_events_filters`, so every device of that person shows the same ones
(`api/organizations/{organizationId}/me/events-filters`: `GET`, `PUT`, `DELETE`; the page reads them once when it opens with no
filters in its address and writes them after each change). It is a preference only; the service stores no event data.

It also serves SCFD's stored copy of an event's image: a route beside the mirror reads the event, takes the Files id from
`facts.images[index].fileRef` and redirects (302) to a short-lived signed WoW2 Files URL, by a read-only tenant key
(`Files:BaseUrl`, `Files:ApiKey`, both optional: with either missing, or Files failing, it redirects to the image's own https
source `url` instead).

Projects: `OcharoEvents.{Api,Application,Domain,Infrastructure,Persistence}`, tests in `tests/OcharoEvents.Tests.{Unit,E2E}`.
Run the API with the `https` launch profile on `https://localhost:8290`; the frontend dev server on `8292` proxies to it.
Prerequisites for the E2E tier: Docker (Testcontainers PostgreSQL).
