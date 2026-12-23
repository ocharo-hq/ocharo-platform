# OcharoEvents.Tests.Unit

*Last updated: 2026-12-23*

Pure logic with no I/O: `EventsQueryParametersTests` (the mirror reads the kit's query into WoD Events' own, every
filter and default as Events' routes read them, the feed's `kinds`, `cities`, `sources`, `status`, `publishedSince` and
`sort` included, a malformed day, instant or wire name refused; the catalog guard) and
`OcharoAppsSettingsExtensionsTests` (which `OcharoApps:*` addresses the runtime config may publish) and
`EventImagesServiceTests` (the event image route's lookup: the Files request built from the event's own
`facts.images[index].fileRef` for five minutes inline; an index out of range, an image with no `fileRef` and another catalog answer not found
without asking Files; Files unconfigured, refusing, throwing or too slow, or a `fileRef` that is no file id, answers the
image's own https source link, and not found when that link is not absolute https or carries credentials; a caller's
cancellation still cancels).

`EventsPublishedSinceTests` (`publishedSince` read by Events' rule, crossing in UTC) and `EventsFiltersLimitsTests` (each
list's longest value, and a body with every list full and escaped).

`EventsFiltersParserTests` and `UserEventsFiltersServiceTests` (a person's saved Events filters: the parser takes only `filters`
with its five lists and `expectedRevision`, a missing list is empty, an unknown or repeated key, a wrong type, 51 values, 65 characters, a control
character, an empty value, invalid JSON and a body over the limit are refused as validation errors naming the field, 50 values,
64 characters and a body of exactly the limit are kept, values are trimmed and duplicates dropped in order, an empty set is accepted as given; the
service stamps a save to the millisecond, stores nothing for a refused body, replaces the earlier set, and reads and deletes
only the signed-in person's row in the route's organization, against an in-memory repository).

Prerequisites: none. Run `dotnet test tests/OcharoEvents.Tests.Unit` from the backend solution directory.
