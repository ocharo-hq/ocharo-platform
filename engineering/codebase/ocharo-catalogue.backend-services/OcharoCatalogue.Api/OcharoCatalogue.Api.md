# OcharoCatalogue.Api

*Last updated: 2026-12-23*

The HTTP host: controllers, Identity BFF sign-in and organization access, runtime config, status and the SPA bundle,
plus the verbs `ServiceHost` answers instead of serving: the be sdk's `migrate` and `config check`, and
`import-sqlite [--dry-run]` (`Catalogue/Core/Verbs/`).

## Checked settings

`config check` and every boot run the same rules. A broken value stops the boot; a key under `Catalogue:` or `Files:`
that no record binds stops a deployed boot.

| Setting | Rule |
|---|---|
| `Catalogue:OrganizationId` | set |
| `Catalogue:DataRoot` | not blank |
| `Catalogue:MaximumImageBytes`, `Catalogue:PreviewSize` | above zero |
| `Catalogue:TrustedOrigins` | HTTPS scheme and authority only: no path, no trailing slash |
| `Files:BaseUrl` | unset, or an absolute http or https address |

## Event ids

| Range | Area |
|---|---|
| 8278-8279 | Persistence: the SQLite import |
| 8280-8284 | Host startup (`Configurations/`) |
| 8285-8286 | Infrastructure, media: file ids filled from WoD Files at boot |
| 8287-8288 | Infrastructure, publishing: a release published, a design withdrawn |
| 8289 | Infrastructure, importing: a workspace import from the app |
| 8290 | Infrastructure, publishing: a page preview that could not be kept |
