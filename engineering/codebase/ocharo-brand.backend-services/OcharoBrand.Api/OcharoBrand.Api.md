# OcharoBrand.Api

*Last updated: 2026-12-23*

The HTTP host: controllers, Identity BFF sign-in (sessions and key ring in PostgreSQL) and organization access, the
PostgreSQL storage composition, runtime config, status, the SPA bundle and the `import-sqlite` verb.

## Host composition

- storage: `ConnectionStrings:Database`, filled per target by Wheelhouse; the `brand` migration set in schema `brand`,
  its context with snake_case names, and its readiness check on the bundle's `/health`
- media: WoD Files is called with tokens of Brand's own Identity client, a person's exchanged within their session and
  Brand's own otherwise (`engineering/research/files-adoption.md` #23)
- HTTP: controllers on the SDK wire contract; SDK problem details whatever the client accepts, with Brand's statuses for
  the failures no SDK kind carries; the boot floor holds forwarded headers (loopback and `Deployment:TrustedProxies`),
  OpenAPI and the `429` answer
