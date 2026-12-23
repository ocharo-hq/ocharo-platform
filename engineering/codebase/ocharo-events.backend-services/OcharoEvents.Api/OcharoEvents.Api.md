# OcharoEvents.Api

*Last updated: 2026-12-23*

The HTTP host: the Events page's mirror of WoD Events (`Events/`, OE07), the Telegram delivery's digest routes
(`Delivery/`), each person's saved Events filters (`Preferences/`), Identity BFF sign-in (sessions and key ring in PostgreSQL), the organization access filter (#4), the WoD
Events client composition, the event image route's Files client (`Files:BaseUrl`, `Files:ApiKey`, an optional pair; without them the route redirects to the image's source link), runtime config, status and the SPA bundle. Settings and their
boot rules are in [the service's lead doc](../ocharo-events.backend-services.md). Verbs: the be sdk's `migrate` and `config check`.

The pipeline is the SDK's: secure headers, compression, the Events SPA, `/health` and the SPA fallback (an unknown `/api` route
answers a JSON 404), with problem details whatever the client accepts. Static files, `/api/runtime-config` and
`/api/system/status` answer anonymously; the organization routes need a session and pass the organization access filter.
Forwarded headers are trusted from loopback and `Deployment:TrustedProxies`.
