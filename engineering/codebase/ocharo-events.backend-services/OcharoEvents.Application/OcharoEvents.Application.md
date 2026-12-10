# OcharoEvents.Application

*Last updated: 2026-11-22*

The organization access a request resolved (`Access/`) and the service's error factory (`Events/Errors/`). The Events
page's use cases are WoW2 Events' own, passed through by `Infrastructure` (OE07).

`Preferences/` holds a person's saved Events filters: the models (`EventsFiltersModel`, `SavedEventsFiltersModel`), the
`IUserEventsFiltersRepository` contract `Persistence` implements and `EventsFiltersConstants` (the limits: 50 values per list,
64 characters per value, 8 KB per body).
