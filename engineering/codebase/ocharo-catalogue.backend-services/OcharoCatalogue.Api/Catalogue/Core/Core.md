# Core

*Last updated: 2026-12-23*

HTTP controllers, request bodies and mappings for pieces shared by every feature: errors, policies, serialization, repositories and mappers; the boundary middlewares, including the 503 gate that holds catalogue routes while the retired SQLite store waits and the one that counts an IPv6 caller by its /64 ([Public request limit](../../OcharoCatalogue.Api.md#public-request-limit)); and the `import-sqlite` verb.
