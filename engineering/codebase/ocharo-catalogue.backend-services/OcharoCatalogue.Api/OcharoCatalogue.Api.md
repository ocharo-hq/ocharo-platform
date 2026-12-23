# OcharoCatalogue.Api

*Last updated: 2026-12-23*

The HTTP host: controllers, Identity BFF sign-in and organization access, runtime config, status and the SPA bundle,
plus the verbs `ServiceHost` answers instead of serving: the be sdk's `migrate` and `config check`, and
`import-sqlite [--dry-run]` (`Catalogue/Core/Verbs/`).

## Checked settings

`config check` and every boot run the same rules. A broken value stops the boot; a key under `Catalogue:`, `Files:`
or `ProductReleases:` that no record binds stops a deployed boot.

| Setting | Rule |
|---|---|
| `Catalogue:OrganizationId` | set |
| `Catalogue:DataRoot` | not blank |
| `Catalogue:MaximumImageBytes`, `Catalogue:PreviewSize` | above zero |
| `Catalogue:TrustedOrigins` | HTTPS scheme and authority only: no path, no trailing slash |
| `Files:BaseUrl` | unset, or an absolute http or https address |
| `ProductReleases:KeptSnapshotCount` | above zero; 20 when unset |
| `ProductReleases:SnapshotRetention` | zero to 36500 days; `90.00:00:00` when unset |
| `ProductReleases:SnapshotSweepInterval` | zero (off) or above; `1.00:00:00` when unset |
| `RateLimits:Policies:public:PermitLimit` | above zero; 3000 when unset |
| `RateLimits:Policies:public:Window` | above zero; `00:01:00` when unset |

## Public request limit

Every catalogue route that needs no session is limited per address: the feed, the published reader's API, its files and
the images (`api/public/*` and the anonymous `api/catalogue/media/*`). Over the limit a route answers 429 with
`Retry-After`. Health, status, runtime config, sign-in, the SPA bundle and every route for members are not limited.

- An address is one IPv4 address, or one IPv6 /64, since a home or a phone holds a whole one (`PublicNetworkMiddleware`).
  `X-Forwarded-For` counts only when the ingress sent it (`Deployment:TrustedProxies`).
- A signed-in member is counted alone (`PartitionBy` is `User`), so an office at work never uses up its address.
- Why 3000 a minute: a 48-page catalogue with 12 images on a page is 721 requests with every page's preview, original and
  PDF, and lazy loading asks for far fewer. Four such visitors of one phone operator's shared address fit in a minute.
  The Blog reads the feed once for each catalogue page it renders and Marketing once for each language, from one server
  address: 50 reads a second fit.
- Memory is bounded (`PublicAddressTracker`): the first 10,000 addresses of a window are counted apart, any further one
  shares one of 4,096 counts. The limiter keeps one count for each address it is given, so without this a crowd of
  invented addresses would fill the memory. Ordinary traffic stays far under 10,000 addresses a minute; above it a
  further visitor shares a count with few others, and which ones changes with every start of the host. A flood of
  900,000 addresses holds the host at 310 MiB, where one count for each held 930 MiB.

## Event ids

| Range | Area |
|---|---|
| 8278-8279 | Persistence: the SQLite import |
| 8280-8284 | Host startup (`Configurations/`) |
| 8285-8286 | Infrastructure, media: file ids filled from WoD Files at boot |
| 8287-8288 | Infrastructure, publishing: a release published, a design withdrawn |
| 8289 | Infrastructure, importing: a workspace import from the app |
| 8290 | Infrastructure, publishing: a page preview that could not be kept |
| 8291-8297 | Infrastructure, product releases: the first one made or left out, one published, one withdrawn, one made after a rollback, old content deleted, changes a boot left waiting |
