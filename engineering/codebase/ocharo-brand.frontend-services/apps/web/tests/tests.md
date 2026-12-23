# Tests

_Last updated: 2026-12-23_

Vitest unit and component tests over happy-dom; run `pnpm test` from the workspace root after `pnpm install`. No API, browser or
network is needed: each test stubs `fetch` (the session, status and runtime-settings routes) or mocks Brand's endpoints.

- `BrandFrame.test.ts`, `BrandFrameUiMessages.test.ts` — the Ocharo frame: sidebar, phone bar, app menu, breadcrumb,
  not-found place and the English-only interface (a language change ignored, no language list, a phrase with no entry answering its English source).
- `UseUiLocale.test.ts` — a stored `uz` choice (`ocharo.operator.locale`) leaves the interface English and is not overwritten; a change to any other language is ignored.
- `BrandAccountMenu.test.ts` — the SDK BFF session: account menu, sign-in redirect and failed sign-in, sign-out, CSRF,
  expiry and refusals.
- `BrandQueryState.test.ts` — the query-backed brand store: first-read outcomes, refresh, the command lock, session
  lifetime and skeleton geometry.
- `BrandApi.test.ts` — Brand's endpoints over the SDK client and their safe failure copy.
- `OverviewPage.test.ts` — publishing (asked first, the note kept on a refusal) and the live logos' preview addresses.
- `IdentityPage.test.ts` — unsaved edits holding a navigation, and both ways out of a save someone else beat.
- `AppearancesPage.test.ts` — uploads, the form's checks, Tashkent times, the clock-driven list and cancelling.
- `AppearancesRevision.test.ts` — the revision a save or cancel names, and every way out of a refused one.
- `AppearancesLeave.test.ts` — the question before a typed event form is left or replaced.
- `AppearancesClose.test.ts` — the question before Close drops what was typed.
- `BrandLateFile.test.ts` — a file chosen after its page closed or another person signed in uploading nothing.
- `BrandToasts.test.ts` — toasts cleared for another person, and kept for the same one.
- `BrandSessionForms.test.ts` — an expired session keeping what is typed, and dropping it for a refused account.
- `BrandNextPerson.test.ts` — another identity seeing and saving nothing the last one typed.
- `BrandApproval.test.ts` — the approval-only controls, and the reason shown when they are off.
- `BrandHistory.test.ts` — older releases and draft revisions, and who made them.
- `BrandContract.test.ts` — the server's own refusals, the re-read after a conflict, people's names and the sample.
- `ImageLimit.test.ts` — a picture over the pixel limits told before the upload, and left to the server when unreadable.
- `ConnectPage.test.ts` — the copy buttons.
- `BrandFirstPaint.test.ts` — `index.html` (English `lang`, title and splash label), the pre-paint colour script, the icons and the splash twin.
- `OcharoAppsConfig.test.ts` — the app menu's runtime and build-time addresses.
- `OcharoAppsProduction.test.ts` — a production build's menu: only the apps given an address, none on `localhost`.
- `BrandOwnAppEntry.test.ts` — Brand keeping its own entry in the menu when no address is configured for it.
- `Architecture.test.ts` — the layer import rules.
- `helpers/` — the app and store mounts, the Brand fixtures and the page lookups they share.
