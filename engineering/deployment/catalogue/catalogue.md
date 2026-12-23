# Catalogue deployment

*Last updated: 2026-12-24*

`Dockerfile` builds the single host (SPA in `wwwroot`) from the `engineering/codebase/` context. Wheelhouse deploys it as the `catalogue` service and site of `../deploy.yml`, signed in through Ocharo's Identity (client `catalogue`); the image needs `Identity:Client:*`, `Catalogue:OrganizationId` and `ConnectionStrings:Database` to boot, so it has no stand-alone local compose file. Details: `../deployment.md` § Brand and Catalogue pilots.

Catalogue keeps its state in schema `catalogue` of the product database (`ocharo_{env}`, shared with Desk, Identity and Studio): products and their revisions, collections, media rows with their Files ids, settings, product releases, named catalogues, releases and their artifacts, publications, and the Data Protection key ring (`catalogue.data_protection_keys`). BFF sessions live in schema `catalogue_cache`, so a restart or deploy keeps everyone signed in. The deploy's `migrate` item applies the `catalogue` set and the cache's `distributed_cache` set before Catalogue restarts; a deployed boot only verifies their levels. The `catalogue-data` volume stays mounted at `/data`: it holds the blobs stored before WoD Files and, until the move below, the retired SQLite store.

Rules: wow-two-ws/conventions/development/repo/structure/repo-structure.md

## Product releases

The public feed serves product releases since migration `002`. The API and the web app that carry them ship together, in one image: from the first boot on, a save reaches Marketing and the Blog only through the web app's Releases page, so never deploy a build of the API without it.

The deploy needs no operator step: `migrate` adds the tables while the old host keeps serving, and the new host makes release 1 from the products the feed showed, before it answers a request. When that write fails, the boot stops, so the `/health` probe fails the deploy; the next boot starts over. A target without a public product gets no release and answers 503 `no_product_release` until somebody publishes; so does one that has no release yet when anybody saved on this build, or the host itself into an empty store.

- `migrate` runs `002` to `006`, and the old host keeps serving on that schema. No new setting is required: the `ProductReleases` ones have defaults.
- Check before and after the deploy: `GET /api/public/catalogue?locale=uz` answers 200 with the same products.
- Before the deploy, renumber collections that share a sort order: they may swap places once, at the first upgrade.
- After a rollback and a second deploy, what the site shows depends on whether anybody saved on this build since the last release ([the rule](../../codebase/ocharo-catalogue.backend-services/OcharoCatalogue.Infrastructure/Catalogue/ProductReleases/ProductReleases.md)):
  - Nobody did: the site shows what the rolled-back build showed. The history on the Releases page has one more release, made by the system. Nothing to do.
  - Somebody did, even a private note, or an owner had put an older release back: the site returns to the release from before the rollback, without the products and collections the rolled-back build took off. Everything else that either build saved waits: new products, prices, texts, languages, stock, collections and settings, also those visitors saw during the rollback. The log says how many (`saved changes are not public`, event 8297).
  - Where to publish them: Catalogue, Releases, the card "Not public yet". It lists each change; somebody with `catalogue:approve` publishes them with a note. Do it right after the deploy, because until then the site shows the prices and stock from before the rollback.
  - Before a planned rollback, publish what waits and save nothing more: the second deploy then keeps the site as it is. A save that changes nothing for visitors, such as a private note, cannot be published alone, so after one the second case applies.
- A restart alone never publishes a person's save.
- A release withdrawn before the rollback stays withdrawn after it: an owner publishes from Releases.
- What each release showed is deleted when it is older than 90 days and not among the newest 20; its row stays. Settings: `ProductReleases:SnapshotRetention`, `ProductReleases:KeptSnapshotCount`, `ProductReleases:SnapshotSweepInterval` ([Product releases](../../codebase/ocharo-catalogue.backend-services/OcharoCatalogue.Infrastructure/Catalogue/ProductReleases/ProductReleases.md)).
- Products, prices, stock and collections saved from now on reach Marketing and the Blog with the next publish only.

## PostgreSQL move

The retired store is `/data/ocharo-catalogue.db` plus the file key ring in `/data/keys`, on the `catalogue-data` volume. The image's `import-sqlite [--dry-run]` verb copies it once per environment, after the deploy that carries the move. Until it runs, every `/api/catalogue` and `/api/public` route answers 503 (`storage_moving`), the published reader included; sign-in, `/health`, status and runtime config stay up, and the boot neither seeds nor fills Files ids.

Dev first, then prod, the same steps on each:

1. Deploy the release that carries the move. Its `migrate` item creates schemas `catalogue` and `catalogue_cache`; Catalogue boots and answers 503 on its routes.
2. Run `dotnet OcharoCatalogue.Api.dll import-sqlite --dry-run` as an operator job on the target's image, with the target's settings and the `catalogue-data` volume at `/data`. It writes nothing; its `import-result` line counts the rows it would copy.
3. Run `dotnet OcharoCatalogue.Api.dll import-sqlite` the same way. It reads `LegacySqlite:Path` (default `{Catalogue:DataRoot}/ocharo-catalogue.db`, `/data/ocharo-catalogue.db` in the image) and `LegacySqlite:KeysPath` (default `DataProtection:KeysPath`, else `{Catalogue:DataRoot}/keys`), copies every row and key PostgreSQL lacks in one transaction with its id, revision, hashes, Files ids and instants, verifies every table by row count and a SHA-256 over each row's canonical content (bytes by their SHA-256), then renames the file to `ocharo-catalogue.db.imported-{UTC stamp}`. The key folder and the blobs stay where they are.
4. Read the last stdout line, `import-result {json}`: per table `rows`, `copied`, `diverged` and the two digests, `sqliteSha256` equal to `postgresSha256`; then `keys`, `fileIds` and `publications`. Counts and digests only, never rows, ids or keys.
5. Check the move: `/c/wave1-check` and its PDF open; Catalogue's product list matches; restart Catalogue and the session stays signed in.

Exit `0` means copied, planned or nothing to copy (a rerun after the retire finds nothing and copies nothing); `1` means refused — a row PostgreSQL holds with other content, a row breaking a key, an unknown argument or no schema yet — with nothing written and the SQLite file untouched; `2` means failed. After prod's copy, a later release drops the volume once its blobs live in Files (`v0.2` Iteration 13).
