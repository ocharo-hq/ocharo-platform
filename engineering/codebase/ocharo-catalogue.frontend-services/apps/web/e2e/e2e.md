# Catalogue browser suite

*Last updated: 2026-12-23*

Playwright tests that drive the product editor, the releases, the gallery, the Web designer, the PDF designer and the
public reader in Chromium against the real Catalogue host and a PostgreSQL database. Findings of the first runs: the
[designer audit](../../../../../research/catalogue/2026-10-27-designer-audit/designer-audit.md).

## Run

From the pnpm workspace root:

```sh
pnpm e2e                      # whole suite
pnpm e2e rtl.spec.ts          # one file
pnpm e2e -g "PDF designer"    # by title
```

`pnpm e2e` type-checks the suite (`tsconfig.e2e.json`) before running it; the app's `typecheck` and `build` leave it
out, because the container build copies only the application sources.

Requirements:

- the .NET 11 SDK with its HTTPS development certificate (`dotnet dev-certs https`), and `WOD_PACKAGES_TOKEN` in the
  environment while the packages are not restored yet
- Docker, or `CATALOGUE_E2E_DATABASE` (below)
- the workspace's Node and pnpm, installed (`pnpm install`)
- the Chromium of the pinned Playwright: `pnpm --filter @ocharocatalogue/web exec playwright install chromium`
- optional: `tesseract` with the `eng`, `ara`, `fas` and `urd` languages, which reads the text of exported PDFs back; a
  missing language leaves its check out and says so in the test's annotations
- `original-design.spec.ts` needs the template images from Git LFS (`git lfs pull`); otherwise it is skipped

## Host

`support/start-api.mjs` builds the web app (`vite build`) and `OcharoCatalogue.Tests.BrowserHost`, migrates a fresh
database with the host's `migrate` verb, as a deploy does, and serves both from one HTTPS origin on a free port, as the
image does. No Vite server, proxy or trusted certificate takes part.

- the database is a throwaway `postgres:18-alpine` container that keeps its data in memory; `CATALOGUE_E2E_DATABASE`
  names a disposable database on another server instead
- images, releases and the built web app go to a temporary folder; no `appsettings*.json` of the API and no developer's
  `App_Data` is read
- when the run ends, the script stops its own processes and removes its container and folder; a run killed with
  `SIGKILL` can leave a container, which `docker ps --filter label=ocharo-catalogue-e2e` lists
- `CATALOGUE_E2E_PORT` fixes the port and `CATALOGUE_E2E_WORKERS` the number of workers (2)

## Sign-in

The host's test sign-in reads the person from the `X-Test-Person` header, and no call reaches Identity:
[OcharoCatalogue.Tests.BrowserHost][browser-host].

- `page` and `request` are the organization's owner, who edits and approves; `request` also carries the session's
  antiforgery token, which the web app reads for itself
- `visitor` is a page of its own browser context without the header: every test of the public reader uses it

## Tests

Each test seeds its own synthetic products and catalogues through the API, with a run token in every name and slug, so
tests share one database and run in parallel. Nothing is retried and nothing sleeps: a test waits for what a person
would see. The public feed and a product's images answer a visitor only after a product release: `support/releases.ts`
makes one. All tests share the live release, so a test names its own products and never counts them. Every test fails
on an uncaught page error or an unexpected console error; a test that expects one, such as a refused stale save, allows
it explicitly. A known defect is a test marked `test.fail`, which turns red once it is fixed.

| File | Covers |
|---|---|
| `product-editor.spec.ts` | A new product with text, image and activation; one name is enough; a save conflict |
| `edition.spec.ts` | An uploaded image placed and printed; an edition from review to withdrawal |
| `product-release.spec.ts` | A price saved, signed as unpublished, published, brought back, withdrawn; widths |
| `prepared-edition.spec.ts` | An edition an editor prepared, reviewed and published by an owner; an outdated one |
| `gallery.spec.ts` | Create, rename, duplicate, activate, archive, restore; web-only, PDF-only and combined ones |
| `web-designer.spec.ts` | Ordered pages, theme, copy, image group, price flags; preview against the released reader |
| `pdf-designer.spec.ts` | Exact page sizes and order; PDF and PNG exports; randomize and undo; field refresh |
| `kept-work.spec.ts` | A price and a design kept past a visit, over a colleague's later save: the choice; pictures |
| `designer-safety.spec.ts` | Page duplicate, remove, undo; revision restore; recovery copy; typed text; stale saves |
| `release.spec.ts` | Missing translation omitted from web and PDF; reader, downloads; pinned releases |
| `languages.spec.ts` | The English-only interface; the catalogue content language switching on its own |
| `rtl.spec.ts` | Arabic, Persian and Urdu content: right-to-left layout, PDF glyphs, Persian price digits |
| `layout.spec.ts` | Gallery and both designers at phone, tablet and desktop widths |
| `original-design.spec.ts` | "Use original design": 16 template pages connected to products, exported and released |
| `export-timing.spec.ts` | Export and preparation time with photo-sized images |
| `support/` | Host script, sign-in, API seeding, product releases, synthetic images, PDF and pixel checks, fixtures |

## Output

- `apps/web/test-results/e2e/<test>/`: downloaded PDFs and PNGs, rendered PDF pages, screenshots and `diagnostics.json`
  (console errors, failed requests, error responses, export timings and annotations).
- `playwright-report/` in the workspace root: the HTML report; traces are kept for failed tests.

## CI

The workflow's `Browser (ocharo-catalogue)` check runs the suite when the Catalogue frontend, backend or the suite
changes (`.github/workflows/publish-docker-image.yml`) and keeps `test-results/` of a failed run for seven days.

[browser-host]: ../../../../ocharo-catalogue.backend-services/tests/OcharoCatalogue.Tests.BrowserHost/OcharoCatalogue.Tests.BrowserHost.md
