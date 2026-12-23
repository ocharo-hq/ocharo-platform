# OcharoEvents.Infrastructure

*Last updated: 2026-12-23*

One handler per message, in each domain's `QueryHandlers/` and `CommandHandlers/`.

The pass-through to WoD Events' brokers. `Events/Services/EventsApiService` serves the Events page's mirror (tracking and its
facet counts, one event, proposals, the workflow and the calendar file), `Delivery/Services/EventDigestsService` the
organization's Telegram delivery from Events' digests. Both call through `Events/Services/EventsCallService`, which refuses a
catalog other than `Events:Catalog` (404) and an unconfigured Events (503) through `EventsCatalogGuard` before any call, and
turns Events refusing the service's access into an upstream failure (502, one warning); everything else passes as the page
sent it (OE07).

`Events/Services/EventImagesService` finds the link to SCFD's stored copy of an event's image: it reads the event through
`EventsApiService`, takes `facts.images[index].fileRef` and asks WoD Files' `IFileUrlsBroker` (read-only tenant key) for a
5-minute signed URL, which it reuses for 3 minutes per organization, event and index. An index out of range or an image with
no `fileRef` is 404; Files unconfigured, failing, throwing or slower than `Files:LinkTimeout` answers the image's own
absolute https `url` instead (404 for any other source link).

`Events/Settings/` holds the `Events` and `Files` sections (`EventsSettings`, `FilesSettings`), whose rules the host checks at
boot, and `Events/Extensions/ServiceUrlExtensions` the https rule for another service's root URL.

`Preferences/` serves a person's saved Events filters, which hold no event data: `Parsers/EventsFiltersParser` is the pure
validation and normalization of a save request's body (rules in the API's `Preferences/Preferences.md`), and
`Services/UserEventsFiltersService` reads, saves (stamping the instant to the millisecond, refusing a stale
`expectedRevision` as a conflict) and deletes the row of the person and organization the resolved access names, through
`IUserEventsFiltersRepository`.
