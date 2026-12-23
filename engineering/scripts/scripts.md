# Scripts

*Last updated: 2026-12-23*

Import and validation scripts for Ocharo data; subfolders hold one script family each.

- [ocharo-templates.md](ocharo-templates.md) — how `import-ocharo-templates.py` imports the editor templates.
- `import-ocharo-templates.py` — importer of the historical editor templates into the Desk application template files.
- [brand/scripts.md](brand/scripts.md) — the Ocharo logo: SVG master build, exports into the apps (here and in
  `ocharo-marketing`) and the replay check.
- [catalogue/scripts.md](catalogue/scripts.md) — Catalogue scripts.
- [events/scripts.md](events/scripts.md) — `validate_events_bundle.py` and the events import bundle.
- `events-e2e-smoke.sh`, `events-e2e-drive.py`, `events-e2e-fixture.json` — the [events end-to-end smoke](#events-end-to-end-smoke).
- [sourcing/scripts.md](sourcing/scripts.md) — sourcing import bundle builder and its test.

---

## Events end-to-end smoke

Carries one synthetic event through SCFD, WoD Events and Ocharo Events on this machine, so a break in a hand-over shows
before a deploy (E29). It is the only check that runs all three services together.

```bash
export WOD_PACKAGES_TOKEN="$(security find-generic-password -a "$USER" -s WOD_PACKAGES_TOKEN -w)"
engineering/scripts/events-e2e-smoke.sh
```

Exit `0`: the event reached Ocharo's feed with its title, start date, city, source link, status `candidate` and review
`published`. Exit `1`: the step that broke, then the last log lines of each service with the run's secrets hidden.

### What it needs

- Docker, `git`, `python3` (3.9+), `openssl`, `uuidgen` and `lsof`.
- `WOD_PACKAGES_TOKEN`, a GitHub token that reads packages: the image builds restore from GitHub Packages and take it as
  a BuildKit secret. `E2E_SKIP_BUILD=1` runs without it.
- Checkouts of SCFD, WoD Events and WoD Files, by default the workspace's `wod-sdk-beta/wod-sdk-beta.{scfd,events,files}`.
- Free loopback ports 18450 to 18454, and 10 GB of free Docker disk: each build of a changed Ocharo Events leaves about
  4.5 GB of build cache.

### While a WoD service does not build

A released image stands in for a build. On 2026-12-23 the `HEAD` of WoD Events and of WoD Files does not build: their
packages treat warnings as errors, and the backend SDK they pin brings `YamlDotNet` 16.3.0, which NuGet reports as
vulnerable (`NU1903`). Until those two are repaired, run with their newest releases:

```bash
E2E_EVENTS_IMAGE=ghcr.io/wod-sdk-beta/wod-sdk-beta.events/events:0.1.49 \
E2E_FILES_IMAGE=ghcr.io/wod-sdk-beta/wod-sdk-beta.files/fss:0.1.29 \
  engineering/scripts/events-e2e-smoke.sh
```

### Time

- Measured on 2026-12-23 on a busy Apple silicon Mac: about 2 minutes on cached images, 3 minutes when Ocharo Events
  changed. The first build is mostly downloads; SCFD's image alone took 8 minutes, 6 of them for the .NET SDK.
- Identity runs as an emulated linux/amd64 image there, and so does every released image, so a Linux host is faster.

### What runs

Containers `ocharo-e2e-*` on the network `ocharo-e2e-net`, each .NET service on HTTPS 8443 under its container name:

| Container | Built from | Database | Port |
|---|---|---|---|
| `identity` | the image tag `deploy.yml` pins | `db19` | 18450 |
| `scfd` | SCFD's `HEAD` | `db19`, database `harvest` | 18451 |
| `events` | WoD Events' `HEAD` | `db18` | 18452 |
| `ocharo-events` | this repository's `HEAD` | `db18` | 18453 |
| `files` | WoD Files' `HEAD` | `db19` | 18454 |

- `HEAD` means a `git archive` copy in the run's temporary folder: the run never builds or writes in a checkout, and
  uncommitted edits are not tested. `E2E_WORKING_TREE=1` builds Ocharo Events from this working tree instead.
- `db19` is PostgreSQL 19 and `db18` PostgreSQL 18, the major version each service's own compose file or tests use.
- WoD Files holds one tenant, `ocharo`, with one key that reads and writes. SCFD refuses to start without Files, because
  it uploads the logo of each publisher it declares.
- The fixture is the only source. SCFD's worker, its integrations and Events' digests are off, and no outside name
  resolves inside a service, so nothing can call a publisher, a model provider or Telegram.
- Every password, key and certificate is generated for the run.

### Steps

1. Identity: sign the test owner up, make the owner instance admin, create Ocharo's organization with a preset id.
2. SCFD: `migrate`, then `ocharo setup --publisher afisha --selector`. `afisha` is the one publisher SCFD registers for
   Ocharo. Then the host starts with service tokens only (`Scfd:ServiceAccess`).
3. Events: `migrate`, `catalog ensure ocharo-fashion`, `workflow put` with `deployment/events/ocharo-workflow.json`, and
   `intake check` on the one intake source, `Filter: selector:ocharo-events`.
4. Ocharo Events: `migrate`, then the host, as Identity client `ocharo-events`.
5. The record: post the fixture capture to SCFD (`POST /api/posts/captures`), expect `post.new` with verdict `match` from
   the selector subscription, poll Events' intake once as the owner, then sign in to Ocharo Events and read the feed.

The fixture carries its own tags at tier `smallModel`, as SCFD's selector contract test does, because a local run has no
model provider. The smoke covers the selector, delivery, Events' intake and Ocharo's routes, not the tagging model.

### Cleanup and options

- Every exit removes the containers, the network and the temporary files, then fails the run if a container, the network
  or a listening port is left. The four `ocharo-e2e-*:local` images stay as the cache of the next run.
- One run at a time: a second run removes the first one's containers.

| Variable | Use |
|---|---|
| `E2E_SKIP_BUILD=1` | reuse the images of an earlier run |
| `E2E_WORKING_TREE=1` | build Ocharo Events with this working tree's uncommitted edits |
| `E2E_HARVEST_REPO`, `E2E_EVENTS_REPO`, `E2E_FILES_REPO` | other checkouts of SCFD, WoD Events, WoD Files |
| `E2E_HARVEST_IMAGE`, `E2E_EVENTS_IMAGE`, `E2E_FILES_IMAGE` | a released image of that service instead of a build of its `HEAD` |
| `E2E_IDENTITY_IMAGE` | another Identity image |
| `E2E_FIXTURE` | another fixture file |
| `E2E_PORT_BASE`, `E2E_SUBNET` | other ports (default 18450) or network range (default `10.213.77.0/24`) |
| `E2E_KEEP=1` | leave everything running for inspection; the script prints the stop command |
