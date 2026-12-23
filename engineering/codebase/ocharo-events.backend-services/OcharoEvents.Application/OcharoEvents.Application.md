# OcharoEvents.Application

*Last updated: 2026-12-23*

The organization access a request resolved (`Access/`), the service's error factory (`Events/Errors/`) and one message per
use case in each domain's `Queries/` and `Commands/`. The Events page's use cases are WoD Events' own, passed through by
`Infrastructure` (OE07).

`Preferences/` holds a person's saved Events filters: the models (`SavedEventsFiltersModel`, `EventsFiltersSnapshot`), the
`IUserEventsFiltersRepository` contract `Persistence` implements and `EventsFiltersConstants` (the limits: 50 values per list;
64 characters for a region, kind or stage key, 200 for a city or source name, 211 for a `@` channel source, the last two
WoD Events' own; a body of at most 184,996 bytes).
