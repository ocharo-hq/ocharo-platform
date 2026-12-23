# Tests

_Last updated: 2026-12-23_

Vitest unit and component tests over happy-dom; run `pnpm test` from the workspace root after `pnpm install`. No API, browser or network is needed: `setup.ts` starts each test signed in as the owner, so pages render their editing controls, with its own query client, so no read is cached from another test; sign-in and sign-out addresses are recorded instead of followed. A test that mounts the app root has its provider read `/api/identity/session` instead. Each test stubs `fetch` or mocks Catalogue's endpoints; the settings read and the read of unpublished changes, which answers "none", are mocked for every page, and a test that cares about them mocks them again. A test may take 20 s, since a page test mounts a whole page. `helpers/` holds the app mount, the session fixtures and the test transport; the browser suite lives in `../e2e/`.
