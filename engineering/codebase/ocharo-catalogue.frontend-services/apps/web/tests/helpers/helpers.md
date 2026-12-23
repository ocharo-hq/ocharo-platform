# Helpers

_Last updated: 2026-12-23_

Shared test mounts and fixtures.

- `CatalogueApp.ts`: `mountCatalogue`, the whole app through the real route table, with the host stubs and a viewport width.
- `IdentitySessions.ts`: the owner session and its publisher.
- `TestHttp.ts`: `httpOver`, the SDK client over a mocked `fetch`.
- `ProductsHost.ts`: the products list and editor over browser history, with saved products and refusals.
- `SheetPages.ts`: one page at `/sheet` with somewhere to leave to, for the grids, settings and collections.
- `Collections.ts`: a stored collection.
- `HookHost.ts`: `runInApp`, one hook inside an app with a query client and a router.
- `Releases.ts`: product releases, the pages of their history, their changes and prepared editions.
- `DesignerHost.ts`: a designer that renders nothing, over a mocked design API that echoes each save.
- `DesignerScreen.ts`: the real designer page, worked by its visible fields, buttons and keys.
- `DesignCanvasStub.ts`: a drawing canvas, fonts and images for happy-dom, which records the draws.
