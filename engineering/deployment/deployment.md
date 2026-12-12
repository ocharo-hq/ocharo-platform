# Deployment and local runtime

*Last updated: 2026-11-22*

## Artifacts and ownership

`Dockerfile` builds the Vue frontend in a Node stage and publishes the API with that generated
`wwwroot`. `Dockerfile.worker` publishes the independent worker. Both build from
`engineering/codebase/`, require NuGet lockfiles, and run as the image's unprivileged `app` user.
Both images include `libfontconfig1` for the matching SkiaSharp Linux native provider. The API image
build runs the `media verify` verb as that same user: it decodes a known PNG through the production
validator and verifies its hash without contacting PostgreSQL or starting HTTP. This catches missing
native dependencies and incompatible native/managed library versions before the image is accepted.

Compose names the local stack `brand-workspace`. PostgreSQL stores its data in the
`brand-workspace_postgres-data` volume. A one-shot `migrate` service runs the API's `migrate` verb;
both ordinary hosts wait for its successful completion. The API also applies pending migrations as it starts
(nothing is pending by then); the executing worker installs only its own queue schema.
The API's separate `brand-workspace_data-protection-keys` volume preserves protected sessions across
process replacement. Its image directory belongs to the unprivileged runtime user.

The checked-in `.env.example` contains a clearly labelled local demonstration password. Use a local
ignored `.env` for any different credentials. The scaffold performs no social-provider requests.

## Resume the existing local review

From the repository root on this Mac:

```bash
python3 engineering/deployment/run-review.py
```

Open `https://localhost:8264` and sign in by phone through Ocharo's local Identity at `https://localhost:8404`
(`.local/identity/`, `@ocharo_local_bot` polling). It requires Python 3.9+, the existing ignored
`.local/verification/compose.env`, the ignored `BrandWorkspace.Api/appsettings.Local.json` (`Identity:Client`), local Docker Desktop,
the .NET 11 SDK, pnpm 10, and the exact Node version in `.nvmrc`. An existing matching
NVM installation is selected automatically; no tools or certificate trust are installed.

A healthy existing API returns its URL immediately. Otherwise the launcher builds the
current API and locked frontend, explicitly applies migrations, and starts the API
using the existing .NET development certificate and stable `host-keys` directory.
HTTPS verification must succeed. `compose.env` is read as literal key/value data;
shell substitutions and environment interpolation are never evaluated by the launcher.

Keep the terminal open. Ctrl+C, terminal closure, and termination clean up its owned
processes. PostgreSQL is reused when already running; otherwise an attached Compose
child starts it. Cleanup records the container ID and start instance before stopping it;
a replacement or externally restarted instance is preserved. Database volumes, credentials, and
session keys are preserved. The launcher starts no worker and never provisions users.
If another unready process occupies 8264/8265, stop its owning terminal before retrying.

Run the launcher regression checks from the repository root:

```bash
python3 -B -m unittest discover -s engineering/deployment/tests -p 'test_*.py' -v
```

The 12 checks cover literal configuration, readiness, ownership, and shutdown behavior.
They mock process, network, and signal boundaries, use temporary fixture credentials,
and never start Docker or modify a running review. Live runtime acceptance is separate.

## Start the packaged stack

Run from `engineering/deployment/`:

```bash
docker compose --env-file .env.example build
docker compose --env-file .env.example up
```

`up` stays attached so its logs and shutdown remain owned. In another terminal:

```bash
./check.sh
docker compose --env-file .env.example ps
docker compose --env-file .env.example logs --tail 50 api worker migrate
```

The public application shell and diagnostics are at `http://127.0.0.1:8377`. Operator access requires
HTTPS; [operator setup](operator-access.md) documents provisioning and the optional packaged TLS listener.
The local container HTTP endpoint is bound only to loopback. `check.sh` validates API readiness, actual
worker heartbeat, root/deep-link SPA responses, and JSON errors for unknown API paths and methods.

Stop this stack without deleting its database:

```bash
docker compose --env-file .env.example stop
```

The task owns only this Compose project. Do not stop other products or remove volumes during routine
verification. Backup restoration and production rollout are separate work; they are not proven by
local container startup.

## Schema and harmless queue diagnostics

The API applies the schema as it starts, before it listens: embedded SQL migrations through the shared SDK
runner under a PostgreSQL advisory lock, then the provider-owned Hangfire schema. Readiness therefore never
precedes them; an unreachable database is retried ten times, two seconds apart, and any other failure aborts
startup, so a rollout stops on an unmigrated schema. The same steps run explicitly, without serving:

```bash
dotnet run --project BrandWorkspace.Api --no-launch-profile -- migrate
```

That command runs from the backend directory with `ConnectionStrings__Database` configured.
The access migration includes framework-generated Identity DDL; Identity does not run a second
migration system. Re-running verifies source integrity.

Client-only diagnostics run from the worker image without starting a worker server:

```bash
docker compose --env-file .env.example run --rm --no-deps worker --enqueue-probe
docker compose --env-file .env.example run --rm --no-deps worker --probe-status JOB_ID
```

Replace `JOB_ID` with the returned identifier. The probe writes only its technical completion receipt.
A queued probe remains pending while the worker is stopped; a replacement worker can complete it from
the existing PostgreSQL state. This is a queue durability check, not a publication or exactly-once proof.

## Health semantics

- `/health`: the be sdk's endpoint; 200 while PostgreSQL is reachable and Desk's schema is current, else 503.
- `/api/system/status`: foundation metadata, the informational version and latest worker heartbeat (`waiting`, `healthy`, `stale`).
- Worker image health: process liveness only. Read system status for heartbeat freshness.

These endpoints expose only technical diagnostics. Authenticated preparation lives under the
organization API boundary and requires current membership.

## Ports

| Surface | Local port |
|---|---|
| API development | HTTPS 8264; 8265 reserved |
| Vue development | HTTPS 8378 |
| Packaged API and SPA | HTTP 8377; optional HTTPS 8376; loopback only |
| PostgreSQL | 8270, loopback only |
| Events smoke (`events-e2e-smoke.sh`): Identity, SCFD, Events, Ocharo Events, PostgreSQL | 18450 to 18454, loopback, only while it runs |
| Worker | No HTTP listener |

Use the shared [port ledger](../../../../../../../../../conventions/deployment/hosting/ports.md) when adding services.
Default Vite uses mkcert; certificate trust stays user-controlled. Development and browser checks use HTTPS only. Vite proxies `/api` to the
HTTPS development API. Browser application and API requests remain same-origin.

### Replay mode

Ocharo Events' dev server can answer its whole `/api` itself from a snapshot of the dev API's real responses, for working on the
layout locally with real events: `pnpm dev:replay` from `codebase/ocharo-events.frontend-services/` (still `https://localhost:8292`). Live dev
data is out of reach from `localhost` (the dev Identity accepts only the dev callback, the edge rejects a `localhost` Host), so no proxy and
no sign-in is involved: the session is synthetic, filtering, sorting, facet counts and the summary are computed over the snapshot, and
every write answers 403. The snapshot lives in the ignored `.local/events-replay/` and is captured by hand from a signed-in dev tab;
`apps/web/dev/dev.md` holds the capture, the served routes and the simplifications. `pnpm dev` and the production build are unchanged.

## CI and publication

`publish-docker-image.yml` is the Wheelhouse marker and the only CI file: it calls the shared `delivery.yml` of
`wod-platform.pipelines`, pinned to `v0.18.0`, with the checks below. A
docs-only push builds nothing; any other runs the checks whose paths changed (each app's frontend and backend; the image
worker's tests; the deployment composition) and every check when a shared file changes. A `renovate/**` push, such as
Renovate's bump of the pinned Identity image's tag, runs the checks and publishes nothing; Renovate fast-forwards `main`
once they pass. Publication then builds the services in `deploy.yml` that
changed, as `ghcr.io/ocharo-hq/ocharo-platform/{desk,jobs,image-worker,brand,catalogue}`; `identity` is WoD's public
Identity image, pinned by tag, and builds nothing; CI itself builds no image. Jobs fetch only the LFS files under `engineering/codebase/`. Work happens on `main` and short-lived
branches only: a `main` build releases `vX.Y.Z` with `ocharo-platform-release.tar.gz` and reaches dev
automatically; any other branch builds a candidate that reaches dev only by hand.
Wheelhouse deploys that bundle; PostgreSQL, settings and the volumes come from its targets.
CI restores and image builds read the WoD SDK packages from GitHub Packages with the repository secret
`WOD_PACKAGES_TOKEN`; an image build, local Compose included, takes it as the BuildKit secret `wod_packages_token`.

## Target settings

Pipelines mounts each service's target settings file at `/app/appsettings.Target.json`; the
backend SDK (`11.0.23-beta`) reads it. Both environments run as .NET `Production`: `deploy.yml` leaves
`dotnetEnvironment` off. `deploy.yml` is descriptor 2 and types its keys under `settings.keys` (pipelines
`v0.10.0`; generated and linked keys from `v0.14.0`; `configCheck:` from `v0.15.0`): the runner refuses a deploy missing
a required key, and Wheelhouse checks each saved value against its type and keeps a secret in its vault.

| Service | Site | Required settings | Source |
|---|---|---|---|
| `desk` | `desk`, public | `ConnectionStrings:Database` | the target's PostgreSQL (`needs: [postgres]`) |
| | | `AllowedHosts`, `Deployment:TrustedProxies` | derived by Wheelhouse |
| | | `DataProtection:KeysPath`, `DataProtection:ApplicationName` | the owner, on the first deploy |
| | | `Identity:Client:Authority` | linked to `Sites:identity:Url`, the value identity's issuer takes |
| | | `Identity:Client:ClientSecret` | linked to identity's `Identity:Server:Clients:0:ClientSecret` |
| | | `Identity:Client:{ClientId,CookieName,PostSignOutRedirectPath}` | `deploy.yml` defaults: `desk`, `__Host-ocharo-desk`, `/` |
| | | `Events:BaseUrl` | linked to identity's `Identity:Server:Resources:3:Uri`: WoD Events (catalog `Events:Catalog`, default `ocharo-fashion`) serves the Events page by client 0's token exchange; Desk keeps no events store since v0.3 Iteration 5, so a deployed Desk refuses to start without it (research/events-adoption.md #7, #8) |
| | | `ImageProcessing:WorkerBaseUrl` | the owner, per environment: `http://ocharo-<environment>-image-worker:8080` |
| | | `ImageProcessing:WorkerKey` | linked to the image worker's `ImageWorker:Key` |
| `jobs` | none | `ConnectionStrings:Database` | the target's PostgreSQL |
| `image-worker` | none | `ImageWorker:Key` (secret; 2 GB memory) | the owner, on the first deploy |
| `brand` | `brand`, public | `AllowedHosts`, `Deployment:TrustedProxies` | derived by Wheelhouse |
| `catalogue` | `catalogue`, public | `AllowedHosts`, `Deployment:TrustedProxies` (1 GB memory) | derived by Wheelhouse |
| `events` | `events`, signed in | `AllowedHosts`, `Deployment:TrustedProxies` | derived by Wheelhouse |
| | | `Files:BaseUrl` (`url`), `Files:ApiKey` (secret), both optional | the owner, once the Files `scfd` tenant's read-only key (`files.read`) exists: WoD Files' address and that key serve SCFD's stored copy of an event's image through the service's image route; with either missing, or Files failing, the route answers 302 to the image's own https source link (else 404), so a card keeps its source photo until the copy is served ([events](events/events.md)) |
| `identity` | `identity`, public | `DatabaseSettings:ConnectionString` | the target's PostgreSQL |
| | | `Identity:Server:Issuer` | linked to `Sites:identity:Url`, the identity site's origin |
| | | signing, encryption and Data Protection certificates, the token key, the one-time-code key, the webhook secret and client 0's (`desk`) secret | generated by Wheelhouse on the first deploy |
| | | `Identity:Telegram:BotUserName`, `Identity:Telegram:BotToken` (secret) | the developer, on the first deploy: the environment's own bot (dev `ocharo_dev_bot`, prod `ocharo_bot`), its name without `@` |
| | | `Identity:Server:Clients:0:{RedirectUris:0,PostSignOutRedirectUris:0}` | the owner, on the first deploy: `{site URL}/api/identity/callback` and `{site URL}/` of `desk` |

- `AllowedHosts` holds the site's hosts, the service's platform name and `localhost` for health probes.
- The image worker's pinned U-2-Net model ships in its image, about 176 MB, checksum-checked at build, so no environment
  provisions a volume. The model loads as the worker starts; a failed load logs an error and `/health/ready` answers 503.
- Desk reaches the image worker over plain HTTP at its platform name (`AllowPrivateNetworkHttp`), the way the ingress
  reaches every service. The bare name `image-worker` isn't used: one `platform` network holds every environment's
  services, so that alias would answer with any of their workers.
- `DataProtection:KeysPath` is the `keys` volume, `/var/lib/brand-workspace/keys`.
- `Deployment:TrustedProxies` names the ingress's address on the server's `platform` network. Forwarded headers
  from any other sender are ignored, so without it sign-in fails behind the TLS-terminating ingress.
- `jobs` declares `dependsOn: [desk]`: it refuses to start before the schema exists, and Desk reports
  healthy only after migrating.
- `identity` runs WoD's Identity image `0.5.39`, with trusted contacts on. Its `migrate` item (`identity` set, Ocharo's database) runs before it
  restarts, then its `configCheck:` item (`dotnet Identity.Api.dll config check`, Wheelhouse v0.12) checks the settings
  the deploy applies, so a refused or retired key stops the deploy while the running release keeps serving. Wheelhouse
  v0.11 makes its three certificates by running the image's `keys generate` without network; each certificate's end
  date is its secret's expiry. Its setup: Identity's `deployment.md` § Pinning the instance.
- The Ocharo instance's own settings are `deploy.yml` defaults (cutover track #20): sign-up by invitation only
  (`Identity:SignUp:Mode` `Invite`), sessions sliding 5 days (`Sliding`, `5.00:00:00`), password and email sign-in off
  (`Identity:Methods:*:IsEnabled` `false`) with no `Identity:Email:*` key, invite sign-up asking a name and a picture
  (`Identity:SignUp:Profile:{DisplayName,Picture}` `Required`) before a codeless bot verification, `UZ` phone numbers only, the Telegram bot on
  a webhook, the hosted pages' `ocharo` theme and `Ocharo` name, and each catalog role's app permissions
  (owner and admin: every app's `edit` and `approve`, Studio's `edit` only; editor: every `edit`; viewer and billing:
  none).
- A 0.5.x boot and its config check refuse the retired `Identity:SignUp:IsEnabled`: delete any value of it Wheelhouse
  stores per environment before the first `0.5.x` deploy.
- Each environment's Identity starts empty and is bootstrapped once, after the first deploy (Identity `0.5.13` on):
  1. the deploy's `migrate` item applies the `identity` set;
  2. Wheelhouse runs the one-off `admin create`, which makes the instance admin only;
  3. the admin signs in to the Identity console by phone (the environment's bot);
  4. in the console, creates the organization "Ocharo" with Desk's preset organization id, becoming its owner;
  5. invites people from the console, each link carrying a role.
  The preset ids travel in the lane chats, never in a repository. Identity `0.5.12` (release `v0.1.15`) still makes the
  organization and its owner in step 2's verb, with the same end state. Desk needs no seed: it projects the organization
  and each person on their first sign-in.
- Clients sit at fixed indexes, since Identity's seeder deletes a client that leaves its settings: 0 `desk` now; 1 `brand`,
  2 `catalogue`, 3 `marketing`, 4 `editorial`, 5 `studio`, 6 `public-build` (client credentials only). Each secret is generated, and the app links
  its own `Identity:Client:ClientSecret` to it with `from:`, so no secret is typed.
- Service tokens: Identity's `Identity:Server:Resources:0` is `desk` (scope `desk.remove-background`) and `:1` is `editorial`
  (scope `editorial.export`). Each `Uri` is an owner key typed per environment as `{site URL}/`, since the boot refuses one
  without its slash. Client 4 `editorial` reaches `desk` as itself; client 6 `public-build` reaches `editorial`. Desk's
  `Identity:Resource:Uri` links to its own site, and background removal takes only such a token, never Desk's cookie.
- Files: `:2` is `files` (scopes `files.read`, `files.write`, `files.share`, `files.admin`; `PermissionNamespace` `files`),
  WoD Files serving tenant `ocharo` on the shared files host B. Its `Uri` is Ocharo's own Files hostname, typed per
  environment with its slash (dev, with no domain: `https://ocharo-files-dev.{products host}.sslip.io/`), so the later move to Ocharo's own instance changes no entry; its `SignalUrl`
  is `{Uri}signals/identity`. Clients 0 to 5 reach it for a person by token exchange, and 0 to 4 also as themselves by
  client credentials, each with `files.read` and `files.write`. Owner and admin hold `files:read`, `files:write`,
  `files:share` and `files:admin`, editors `files:read` and `files:write`, viewers `files:read`, since Files reads only
  `org_permission`. Each app's `Files:BaseUrl` is an owner key too, typed as that same Uri: B is no site of this
  descriptor. Brand reads it first (wave 1): with it Brand stores in Files and redirects its media routes to Files
  links; logos stored before Files read from `brand-data` until the migration moves them. Catalogue's product images
  follow the same way on `catalogue-data`, and so do its released PDFs and page PNGs, which SQLite held before. Plan:
  `research/files-adoption.md`.
- Revocation signals: on `identity`, each client's `SignalUrl` (`{site}/api/identity/signal`, clients 0 to 5) and each
  resource's (`{site}/signals/identity`, resources 0 to 2) is an owner key typed per environment, for the same reason as
  redirect URIs. Each app links its `Identity:Client:SignalUrl`, and Desk and Editorial their `Identity:Resource:SignalUrl`,
  with `from:`, so both ends name one value. Sign-out ends every app's session, and a role change reaches an app's next
  request with no sign-in. A public HTTPS site needs no `Identity:Server:Signals:*`; a private or plain-HTTP one needs
  `AllowPrivateNetworkTargets`, and `RequireHttps` off. Desk's token deny list lives in `cache.distributed_cache`.
- Redirect URIs are owner keys: the descriptor has no URL template, and `Sites:<site>:Url` is the bare origin, which
  Identity registers verbatim and matches exactly against `{origin}/api/identity/callback` and `{origin}/`.
- Marketing, Editorial and Studio register with their own cutover: their sites live in other repositories, and a `from:`
  names only a key or a site this descriptor declares (pipelines `v0.15.0`).
- Desk's BFF keeps sign-in sessions in its own database: the be sdk's PostgreSQL `IDistributedCache`, table
  `cache.distributed_cache` from the `distributed_cache` migration set, which Desk applies with its own schema. With
  the key ring on the `keys` volume, a restart or deploy keeps everyone signed in.

`desk` also reads optional public settings, typed `url` in `deploy.yml`, which it serves anonymously at
`GET /api/runtime-config` for the Ocharo app menu. Each is an absolute HTTPS address without credentials, query or
fragment:

| Setting | Runtime-config key | Links to |
|---|---|---|
| `OcharoApps:Desk` | `OCHARO_DESK_URL` | Desk |
| `OcharoApps:Catalogue` | `OCHARO_CATALOGUE_URL` | Catalogue |
| `OcharoApps:Studio` | `OCHARO_STUDIO_URL` | Studio |
| `OcharoApps:Marketing` | `OCHARO_MARKETING_URL` | Marketing |
| `OcharoApps:Editorial` | `OCHARO_EDITORIAL_URL` | Editorial (the Blog studio) |
| `OcharoApps:Brand` | `OCHARO_BRAND_URL` | Brand |
| `OcharoApps:Atlas` | `OCHARO_ATLAS_URL` | Atlas public site |
| `OcharoApps:Wear` | `OCHARO_WEAR_URL` | Wear public site |
| `OcharoApps:Blog` | `OCHARO_BLOG_URL` | Blog public site |

- Dev and prod values are each environment's site URL as Wheelhouse binds it, such as Desk's own `app` site for
  `OcharoApps:Desk`.
- A key left unset keeps the build-time `VITE_OCHARO_*` value, else the local-run `localhost` address, so set every
  key the menu should link to on a deployed target.
- Desk leaves out a malformed value and logs a startup warning naming the setting; the menu omits that app.
- A changed address takes effect on the next page load; no rebuild or redeploy of the image is needed.

Production credentials, key encryption, backups, identity recovery, and operational acceptance remain
separate work before storing real brand data. No real brand account is provisioned by scaffolding.

Executed verification is recorded in [verification](../research/previous-work/verification.md).

## Events workflow

WoD Events holds Ocharo's workflow (the eight stages with their labels in three languages and the tracking fields'
titles); the Events page only reads it, so a page view writes nothing. The canonical file is
`events/ocharo-workflow.json`, which a frontend test keeps equal to the page's `ocharoWorkflowSpec()`. After a deploy that
changes that file, run this on the WoD Events product through Wheelhouse Run, with the file as the stdin file:

```bash
dotnet Events.Api.dll workflow put --owner-org <Ocharo's organization id> --spec -
```

- `<Ocharo's organization id>` is the environment's `Brand:OrganizationId` setting, Ocharo's organization in that
  environment's Identity and the `org_id` of every token the page exchanges for Events; take it from that setting (dev's
  is also recorded in `research/events-adoption.md` #1), never from this file.
- The verb is idempotent: it writes at the stored revision only when the stored workflow differs, and its last line reads
  `workflow-put-result ok=true stages=8 changed=<true|false> revision=<n>`. A spec Events refuses exits 1 with
  `ok=false reason=…` and writes nothing.
- Until the first run Events holds only its default workflow (other stage keys): the page still shows Ocharo's labels
  from its own spec, but Events refuses a tracking write to a stage it does not hold.
- The page's `PUT workflow` route stays for an admin's own edits; nothing in the app calls it.

## Checks

Two local checks need Docker and touch no deployed host. `check.sh` probes the packaged Desk stack
([above](#start-the-packaged-stack)). `events-e2e-smoke.sh` drives one event through the three services that carry
Ocharo's events, so a break in any hand-over shows before a deploy (E29).

### Events end-to-end smoke

```bash
engineering/scripts/events-e2e-smoke.sh
```

It exits `0` and prints the event's title, start and end dates, city, source link and status, or exits `1` naming the
step that broke and the last log lines of each service. A run takes about 30 seconds on cached images, several minutes
after a service's code changed.

- Needs Docker, `python3` (3.9+), `openssl` and `uuidgen`. Every secret and certificate is generated for the run; no real
  key, token or account is read. The script builds `ocharo-e2e-{harvest,events,ocharo-events}:local` from the working
  trees of SCFD (`wow-two-sdk-beta.harvest`), WoW2 Events (`wow-two-sdk-beta.events`) and this repository, and starts
  Ocharo's Identity at the tag `deploy.yml` pins.
- What runs, as containers named `ocharo-e2e-*` on the network `ocharo-e2e-net`: `db` (PostgreSQL 18, one database each
  for `identity`, `harvest`, `events`, `ocharo_events`), `identity`, `scfd`, `events` and `ocharo-events`. Each service
  serves HTTPS on 8443 under its container name, the address Identity registers, validates and issues tokens for; the
  run's own CA is the only root they trust. Loopback ports: `E2E_PORT_BASE` (default 18450) to +4 for Identity, SCFD,
  Events, Ocharo Events and PostgreSQL. SCFD's worker is off, so nothing is fetched from the internet.
- The steps: sign the test owner up at Identity, make the owner the instance admin (`admin create --user-id`) and create
  Ocharo's organization with a preset id; `ocharo setup --group afisha --group anons --group caex --group uzexpocentre
  --selector` on SCFD; SCFD starts with `Harvest:ServiceAccess` on, so its API takes Identity's tokens only; Events gets
  its migration, `catalog ensure ocharo-fashion`, `workflow put --spec -` with `events/ocharo-workflow.json`, and the one
  intake source `ocharo-events` (`Filter: selector:ocharo-events`, review `auto`), then `intake check`; Ocharo Events
  starts as Identity client `ocharo-events`.
- The record: the driver puts one capture of a `www.afisha.uz` page through SCFD's operator capture route
  (`POST /api/posts/captures`), reads SCFD's selector pull and expects `post.new` with a `match` verdict, polls Events'
  intake once (`POST /api/events/v1/intake/poll`) as the owner, then signs in to Ocharo Events through Identity's code
  flow and reads `GET /api/organizations/{id}/events-api/api/events/v1/catalogs/ocharo-fashion/tracking`.
  Asserted: title, start date (45 days ahead, 19:00 +05:00), city `Tashkent`, source link, status `candidate` (the event is
  untracked, so it takes the workflow's default stage) and review `published`.
- Tagging: a post reaches the selector only once it carries model tags (`type:event`, `domain:style-fashion…`, no
  `timeframe:past`), and a local host has no model provider. The fixture (`events-e2e-fixture.json`) carries the tags,
  tier `smallModel`, in the envelope it posts to the operator capture route, which is how SCFD's own selector contract
  test seeds them. The check therefore covers the selector, delivery, Events' intake and mapping and the Ocharo
  routes, not the tagging model or its prompt.
- The poll runs as the owner, not as a service: Events polls only the sources whose catalog the caller's organization
  owns, so a service token polls none. The script redeems the owner's code with client `ocharo-events` and exchanges
  it for an `events.admin` token, as the app's own client does for a session.
- Cleanup, also on failure or Ctrl+C: `docker rm -f` of every container by name, the network, the temporary files, then
  a check that `docker ps -a` lists no `ocharo-e2e-*` and `lsof` shows nothing listening on the five ports; a leftover
  fails the run. The script starts no process of its own on the Mac.
- Options: `E2E_SKIP_BUILD=1` reuses the images, `E2E_HARVEST_REPO` and `E2E_EVENTS_REPO` point at other checkouts,
  `E2E_IDENTITY_IMAGE` at another Identity image, `E2E_FIXTURE` at another fixture, `E2E_KEEP=1` leaves the stack running
  for inspection (it prints the stop command). Files: `engineering/scripts/events-e2e-{smoke.sh,drive.py,fixture.json}`.

## Convention adoption status

`deploy.yml` lists Desk, jobs, the private image worker and the Brand and Catalogue pilots
([below](#brand-and-catalogue-pilots)). Desk, Brand and Catalogue probe the be sdk's `/health`.

## Brand and Catalogue pilots

Both pilots sign in through Ocharo's Identity instance (G4, 2026-11-03), as Identity clients 1 `brand` and
2 `catalogue` beside Desk's client 0; the public sites of 2026-10-24 ended with it. Each is one service of `deploy.yml`
with its own site and volume:

| Service | Site | Volume at `/data` | Holds |
|---|---|---|---|
| `brand` | `brand` | `brand-data` | blobs stored before WoD Files; the retired `ocharo-brand.db` and key ring until `import-sqlite` |
| `catalogue` | `catalogue` | `catalogue-data` | blobs stored before WoD Files; the retired `ocharo-catalogue.db` and key ring until `import-sqlite` |

- Each host is a BFF (`WoD.Sdk.Beta.Be.Identity.Client`, section `Identity:Client`, routes `/api/identity/*`): the
  authority links to the identity site, the secret to its Identity client, and the cookies are `__Host-ocharo-brand` and
  `__Host-ocharo-catalogue`.
- `{Brand,Catalogue}:OrganizationId` binds each host to Ocharo's organization in that environment's Identity; the host
  refuses to boot without it, and another organization's session gets 403.
- Reads need membership; unsafe methods need `{brand,catalogue}:edit`; publish and withdraw need
  `{brand,catalogue}:approve`. Every unsafe request echoes the session route's `csrfToken` in `X-Csrf-Token`.
- Brand's `/api/public` feed and media and Catalogue's published reader stay anonymous, with
  `Access-Control-Allow-Origin: *` where they had it.
- Rows live in schemas `brand` and `catalogue` of the product database, sessions in each app's PostgreSQL cache
  (`brand_cache`, `catalogue_cache`) and key rings in `{brand,catalogue}.data_protection_keys`, so a restart or deploy
  keeps everyone signed in. The one-time copy from SQLite: `brand/brand.md` and `catalogue/catalogue.md`
  § PostgreSQL move.
- Identity client 1 and 2 each need `RedirectUris:0` `{site URL}/api/identity/callback` and
  `PostSignOutRedirectUris:0` `{site URL}/`, typed per environment like Desk's.
- A deployed host has no private mft seed folders (`Brand:SeedLogoRoot`, `Catalogue:SourceRoot`): Brand seeds its
  identity without logos, and Catalogue starts with no products.

See `../research/convention-audit.md` for the earlier verified checks.
