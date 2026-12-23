# OcharoCatalogue.Tests.BrowserHost

*Last updated: 2026-12-23*

The real Catalogue host with a test sign-in, served to the web app's Playwright suite
(`ocharo-catalogue.frontend-services/apps/web/e2e/`), whose `support/start-api.mjs` builds, starts and stops it.

- `BrowserHost` runs the API's own `Configure` and `ConfigureAsync` with the E2E tier's `CatalogueSignIn` (compiled from
  `../OcharoCatalogue.Tests.E2E/Harness`): a request that names a person in `X-Test-Person` is signed in, any other is
  anonymous, and no call reaches Identity.
- `SessionAuthenticationService` adds the session reference the BFF's cookie would carry. With it
  `GET /api/identity/session` answers the person, permissions and antiforgery token the web app reads, and every write
  needs that token, as in production.

It never ships: no image publishes it, nothing references it, and `IsPublishable` is off. It holds no tests, so a run
of the solution's tests skips it.
