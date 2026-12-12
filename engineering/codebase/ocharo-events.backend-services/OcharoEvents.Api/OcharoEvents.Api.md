# OcharoEvents.Api

*Last updated: 2026-11-22*

The HTTP host: the Events page's mirror of WoD Events (`Events/`, OE07), the Telegram delivery's digest routes
(`Delivery/`), each person's saved Events filters (`Preferences/`), Identity BFF sign-in (sessions and key ring in PostgreSQL), the organization access filter (#4), the WoD
Events client composition, the event image route's Files client (`Files:BaseUrl`, `Files:ApiKey`, optional; without them the route redirects to the image's source link), runtime config, status and the SPA bundle. Verbs: the be sdk's `migrate` and `config check`.
