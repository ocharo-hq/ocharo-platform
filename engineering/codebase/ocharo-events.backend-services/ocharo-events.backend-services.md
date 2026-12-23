# ocharo-events.backend-services

*Last updated: 2026-12-23*

Ocharo Events' backend (`research/events-app.md` #1–#9): one host serving the Events page's mirror of WoD Events
(OE07), the Identity BFF and the SPA built from `../ocharo-events.frontend-services/`. It keeps no event tables: WoD Events holds the catalog and each
organization's tracking, reached by the signed-in person's exchanged token. PostgreSQL holds the Data Protection key
ring and each person's saved Events filters (schema `ocharo_events`) and the BFF sessions (schema `ocharo_events_cache`).

It also keeps each person's Events filters (`Preferences/`): the filters a person chose on the Events page are saved per
person and organization in `ocharo_events.user_events_filters`, so every device of that person shows the same ones
(`api/organizations/{organizationId}/me/events-filters`: `GET`, `PUT`, `DELETE`; the page reads them once when it opens with no
filters in its address and writes them after each change). It is a preference only; the service stores no event data.

It also serves SCFD's stored copy of an event's image: a route beside the mirror reads the event, takes the Files id from
`facts.images[index].fileRef` and redirects (302) to a short-lived signed WoD Files URL, by a read-only tenant key
(`Files:BaseUrl`, `Files:ApiKey`, set together or not at all: without them, or with Files failing, it redirects to the image's
own https source `url` instead).

Projects: `OcharoEvents.{Api,Application,Domain,Infrastructure,Persistence}`, tests in `tests/OcharoEvents.Tests.{Unit,E2E}`.
Run the API with the `https` launch profile on `https://localhost:8290`; the frontend dev server on `8292` proxies to it.
Prerequisites for the E2E tier: Docker (Testcontainers PostgreSQL).

## Settings

Checked when the host boots; a deployed host refuses to serve on a broken rule or on an unknown key under `Events`, `Files` or
`OcharoApps`. A local run is `Development` without `DEPLOY_ENVIRONMENT`.

| Key | Rule |
|---|---|
| `Events:BaseUrl` | required when deployed; an absolute https URL, http on a local run only; unset locally, the Events routes answer 503 |
| `Events:Catalog` | not blank; `ocharo-fashion` by default |
| `Files:BaseUrl`, `Files:ApiKey` | optional, both or neither; the URL under the same https rule |
| `Files:LinkTimeout` | above zero and at most 30 seconds; 5 seconds by default |
| `OcharoApps:*` | optional; an address that is no plain https link is left out of the runtime config with a warning |

## WoD Events refusing access

A 401 from Events, or a token exchange Identity refuses, is the service's fault and not an ended session: every mirrored route
answers 502 with problem `code` `ExternalRejected` and logs one warning naming the operation.

The exception is an exchange refused with `invalid_grant`: the person's session is dead, so the route answers 401 with no
warning. A session the BFF already knows has ended gets 401 before any call to Events.

## Log event ids

| Range | Area | Retired |
|---|---|---|
| 1000-1099 | calls to WoD Events: `1001` access refused | none |
| 1100-1199 | event images: `1101` Files refused a link, `1102` Files did not answer | none |
| 1200-1299 | runtime config: `1201` addresses left out | none |
