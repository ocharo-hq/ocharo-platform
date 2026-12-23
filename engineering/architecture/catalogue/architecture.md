# Ocharo Catalogue — Architecture

*Last updated: 2026-12-23*

> The Catalogue app is the base of Ocharo's Catalogue service and its one writer: products, collections, designs,
> releases and the public catalogue feed (E3, settled with the owner 2026-11-10; `ocharo-ws`
> [app boundaries](../../../../../docs/app-boundaries.md#services)). Desk's Commerce and DesignDocuments, described in
> [Catalogue authoring and outputs](../catalogue-outputs.md), retire once this service holds what only they have:
> a release gate for the product feed, per-image rights approval, and who saved and who published. Studio imports
> move here from Desk (E6). Until then the two stores are not synchronized; a brand is edited in one of them.

```mermaid
flowchart LR
  WS[Maftuna workspace<br/>portfolio/products/*/och-*.json] -->|read-only import, SHA-256| API
  UI[Vue operator app<br/>/] --> API[OcharoCatalogue.Api]
  API --> DB[(PostgreSQL ocharo_env<br/>schema catalogue: document rows + revisions)]
  API --> Blobs[(Blob store<br/>originals + WebP previews)]
  API -->|/api/public/catalogue| MKT[Ocharo Marketing]
  API -->|/api/public/catalogue| BLOG[Ocharo Blog]
```

| Project | Responsibility |
|---|---|
| `OcharoCatalogue.Api` | Controllers that dispatch through `ISender` only, one per resource under `Catalogue/{Products,Collections,Settings,Media,Designs,Publishing,Importing,Exporting}/`; local-pilot boundary (no cross-origin writes); validated `Catalogue` and `Files` settings; seed-on-empty |
| `OcharoCatalogue.Application` | Contracts only: commands, queries and models per subdomain (`Catalogue/Products/`, `Collections/`, `Settings/`, `Media/`, `Designs/`, `Publishing/`, `Importing/`, `Exporting/`), with `Core/` holding `CatalogueErrors`, the stored-JSON options and the repository contracts |
| `OcharoCatalogue.Domain` | `ProductDocument` (locales, pricing tiers, media, review issues, provenance), `CollectionDocument`, `CatalogueSettings`, records |
| `OcharoCatalogue.Infrastructure` | The mediator handlers (`CommandHandlers/`, `QueryHandlers/`) and the foundation services, mappers, policies and validators they share, per subdomain; `MediaStore` and `FilesMediaStore`, the release asset stores, `WorkspaceImportService` |
| `OcharoCatalogue.Persistence` | EF Core over PostgreSQL schema `catalogue` of the product database, owned by the bespoke `catalogue` migration set; a save locks the row it replaces and checks its expected revision (publish, withdraw, archive and restore run serializable); product and design saves write a snapshot; `PostgresBusyExceptionMappingRule`; the Data Protection key ring table; the one-time `import-sqlite` copy of the retired SQLite store |

## Contracts

- `GET /api/public/catalogue?locale=uz|ru|en` — `{ brand, currency, locale, generatedAt, priceNote, garmentTypes, collections[], products[] }`; products carry copy for the requested locale plus all locales, pricing tiers, and images with `url` (`/api/catalogue/media/{sha}`), `previewUrl` (the same + `/preview`, for every image), `width` and `height`. This feed keeps its frozen wire shape — unenveloped, null fields written (`PublicFeedJson`) — because Marketing's catalogue sync reads `pricing` and `retail` without checking they exist; Blog reads it too.
- Every other JSON endpoint answers the SDK wire: the success payload under `{ data }` (`ApiResponse<T>`), SDK JSON (camelCase, null fields left out), and failures as SDK problem details from `AppErrorProblemDetailsFactory` (`type` `urn:wod:error:{Type}`, `code`, `detail`, trace ids). Dictionary keys stay as stored (size labels, language codes, runtime-config names). An upload too large answers 413, one in an unaccepted format 415, a call WoD Files refused 502; a save PostgreSQL could not serialize beside another 409. While the retired SQLite store waits for `import-sqlite`, every `/api/catalogue` and `/api/public` route answers 503 (`storage_moving`).
- Media URLs are content-addressed, and access is decided on every request: public bytes answer `public, no-cache`, private ones `private, no-store`; local bytes carry an ETag, and on WoD Files the route redirects to a 15-minute link, reused by every request while 5 of its minutes are left. `GET /api/catalogue/media/{sha}/content` sends a member the original's bytes from this origin, never a redirect, for the PDF and PNG export.
- Editing API under `/api/catalogue/*` is revision-checked (`expectedRevision`, 409 on conflict). Since 2026-11-03 it
  needs an Ocharo Identity session: reads need membership of `Catalogue:OrganizationId`, writes `catalogue:edit`,
  publish and withdraw `catalogue:approve` (`../../deployment/deployment.md` § Brand and Catalogue pilots).
- `DELETE /api/catalogue/collections/{id}?expectedRevision=` removes the collection at the revision the caller saw: 204; 400 without it, 409 when stale, 404 when it is gone.
- A settings or collection save answers 400, naming the field, for text or a count over its bound (`CatalogueBounds`); only blank entries and repeated sizes or product ids are dropped.
- A garment type with no Russian or English name reads in Uzbek as the feed's `garmentName`; `garmentTypes[]` keeps the stored values.
- Stock: `GET /api/catalogue/products/stock`, `PUT /api/catalogue/products/{id}/stock` `{ expectedRevision, stock: {size: pieces} | null, madeToOrder }`; a row carries `nameUz`, `nameRu` and `nameEn`, as a product row does. The public feed adds `availability` and `availableSizes` only.
- Copy grid: `GET /api/catalogue/products/copy`, `PUT /api/catalogue/products/{id}/copy` `{ expectedRevision, locales }` — replaces only the copy: `uz`, `ru`, `en` and the languages under `additional`. An added language left out keeps its text; one sent as `null` is removed. New wording of an approved language is saved as a draft, here, in the editor and in an import, and a second save approves it.
- Bulk: `POST /api/catalogue/products/bulk/{status,pricing}` saves every product it can change in one transaction, or none when one of them was saved elsewhere meanwhile: 200 `{ changed, skipped: ["{id}: {reason}"] }`.
- Import: `POST /api/catalogue/import/workspace` `{ updateExisting, includeReferenceImages }` reads the host's `Catalogue:SourceRoot`; a request cannot name a folder. Each record passes the editor's rules, and one that fails is a warning in the report, never a stop. "Update existing" keeps what the operator added ([Importing](../../codebase/ocharo-catalogue.backend-services/OcharoCatalogue.Infrastructure/Catalogue/Importing/Importing.md)).
- Export: `GET /api/catalogue/export/{catalogue.json,prices.csv,workspace.zip}`. `catalogue.json` (`ocharo-catalogue/2`) holds settings, products, collections, every design and prepared release, and a list of the stored images they name, without the image bytes. Nothing imports it back yet.
- Designs: `GET /api/catalogue/designs?archived=` lists gallery cards. `DELETE /api/catalogue/designs/{id}?expectedRevision=` archives, and `POST /api/catalogue/designs/{id}/restore` `{ expectedRevision }` brings the design back as a new revision with its earlier releases withdrawn, so nothing is public until it is published again: 409 when the design is not archived, the revision is stale or another design took its slug.
- Releases: a release has one language, and publishing it leaves the design's other languages public, on the address they had; another design publishing there answers 409, naming the design to withdraw. Publish checks that every image and artifact is still stored. Withdraw takes every language down, and an edit saved meanwhile does not refuse it. A preparation that finds an artifact gone from WoD Files uploads it again.
- Public editions: `GET /api/public/catalogue/editions?locale=` lists one language; `GET /api/public/catalogue/editions/{slug}?locale=&release=` answers the current or the pinned release, in the design's own language when `locale` is left out. Images carry `previewUrl`, and `pdf.pages[].previewUrl` points at `/{slug}/assets/{asset}/preview`, a WebP beside the page's original PNG and PDF. While too many previews are being made for the first time, that route answers 429 with `Retry-After` ([Publishing](../../codebase/ocharo-catalogue.backend-services/OcharoCatalogue.Infrastructure/Catalogue/Publishing/Publishing.md)).
- `GET /api/runtime-config` — anonymous, `no-store`, public values only: the `OcharoApps:{Desk,Catalogue,Studio,Marketing,Editorial,Brand,Atlas,Wear,Blog}` settings as `OCHARO_*_URL` keys, the same keys Desk serves. A value that is not an absolute HTTPS address without credentials, query or fragment is left out, with one startup warning naming the setting.
- `GET /api/system/status` — anonymous, `no-store`: `{ service, status, version }` with the informational version. `/health` is the be sdk's, with the database readiness check.
- With SSO enabled, `/c`, `/api/public`, `/api/catalogue/media`, `/health`, `/api/system/status` and `/api/runtime-config` stay reachable without a session.

## Brand

- Print sheets read Ocharo Brand's public kit from the Brand API (`OCHARO_BRAND_API_URL`, build `VITE_OCHARO_BRAND_API_URL`, local `https://localhost:8286/`): the published on-light logo file replaces the text wordmark, and brand links lead the contact lines (catalogue lines that repeat a brand handle are dropped). Brand offline → text wordmark + catalogue contact lines. The app menu's Brand link is the separate Brand app address (`OCHARO_BRAND_URL`, local `https://localhost:8288/`).

## Frame

- Every authoring route renders inside `bootstrap/AppLayout.vue`, mounted through a layout route, which renders the fe sdk's `AppFrame` like every Ocharo app: the 56px bar (Ocharo app button with the version badge, breadcrumb from route metadata, notifications, the account menu with the interface languages), a 248px sidebar of Catalogues, Collections, Products, Stock and Admin › Settings that collapses to a 64px rail, a phone bottom bar with More, and a page column capped at 1800px for the designers. The published reader `/c/{slug}` is a bare `AppFrame`: the wordmark and its limited Settings dialog.
- The layout route's guard awaits the Identity BFF session (SDK `createBffStrategy` and `AuthProvider`) and sends a visit without one to sign-in; a failed sign-in's return or a session read the API did not answer opens the frame, which offers sign-in in another tab. The published reader reads no session: a visit that opens there reads it only when it enters the frame.
- First paint: `index.html` links the Ocharo symbol as the tab icon (ink, reverse for a dark tab strip) and the app tile as `apple-touch-icon.png`, and carries the static twin of the SDK `SplashScreen` (wordmark and bar), which lifts once the session and the first place settle (the reader waits for the place alone).
- Prices, product copy and the print sheet are retained product-wide tools under Products; they stay out of the sidebar because the product editor and the PDF designer supersede them.
- App menu addresses resolve at startup through the SDK config seam: `/api/runtime-config`, then `VITE_OCHARO_*` build values, then local defaults.
- The SDK `ocharo` theme (`theme-ocharo` on `<html>`) supplies every colour and the frame glass; `ColorModeProvider` keeps the stored appearance under `ocharo.catalogue.theme` and `/theme.js` applies it before first paint. The top bars, sidebar, menus, notifications and phone bar use the SDK glass variants and `surface-glass*` materials; the image controls over product photos read the theme's `--glass-fill`. Catalogue keeps no glass copy of its own.
- With an Ocharo session the account menu names the person Identity names (name, then email or phone; else "Signed in to Ocharo") and offers sign-out. The apps menu names Editorial by the suite's `Apps menu: Editorial` key, apart from the designer's Editorial style.
- Server reads the frame shares (the catalogue settings, the Brand kit) sit in the SDK query cache, bound to the session, so a sign-out or another person or organization clears them. Local state goes through the SDK storage seam: the interface language and a guest's saved pieces in `localStorage`, a designer's unsaved recovery copy in this tab's `sessionStorage`.

## SDK usage and extraction candidates

- Uses the published kit `WoD.Sdk.Beta.Be 11.0.23-beta` (blob storage, mediator with `AppResult` and its exception-to-result interceptor, problem details, SDK JSON) and `@wod-sdk-beta/fe 0.0.97` (HTTP client, BFF session strategy and auth provider, session-bound query client, storage seam, router and guard, config, colour mode, Ocharo theme and glass, splash, `AppFrame` with its version badge, app switcher and account menu, sidebar and bottom navigation, error boundary, icons, buttons, cards, badges and form fields).
- Product-local candidates for later SDK extraction: revisioned document store (document row + snapshot + expected-revision save), content-addressed media store with previews, local-pilot boundary middleware, CSV formula-safe writer, lazily resolved connection string and blob paths, and the frontend's `sessionStorage` broker (`integration/common/SessionStorageBroker.ts`, the SDK ships only the `localStorage` one).
