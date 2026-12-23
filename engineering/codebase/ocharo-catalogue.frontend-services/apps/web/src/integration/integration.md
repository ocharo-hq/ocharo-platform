# Integration

_Last updated: 2026-12-23_

Endpoint clients over the SDK transport: Catalogue's API and design API, the Identity BFF session and its CSRF-carrying client, the published editions, the Brand kit, design export and preflight, runtime settings and the API status. `common/EnvelopeDecoder.ts` checks an answer's shape before anything reads it.

- **Session**: the first 401 expires a session once. Another person or organization drops the open requests and the cached reads; a refreshed session keeps them.
- **Refused writes**: a 403, or a write refused for a stale CSRF token, reads the session again; the write is never replayed.
- **Design images**: `design/DesignImageLoader.ts` reads stored media at `/api/catalogue/media/{sha256}/content`, which answers bytes; the other media addresses may redirect to another origin.
- **Reasons**: `common/ProblemReasons.ts` lists the `reason` codes of a refusal. A conflict is told by its code; no status alone, sentence or second read decides it.
- **Lost answers**: `common/LostAnswer.ts` tells a write whose outcome never arrived from a refused one, and says to check the history first.
- **Too many requests**: `common/RequestLimit.ts` words a 429 with the seconds its `Retry-After` names, for the operator's pages and the reader.
- **Product releases**: `releases/ProductReleaseApi.ts` reads the history and the waiting changes, and publishes, withdraws and brings back.
- **Editions**: a web-only release is prepared as JSON; one with a PDF as multipart, with the whole PDF and each page's PDF and PNG.
- **Brand kit**: it comes from `OCHARO_BRAND_API_URL`, not from the Brand app's address; without it the print sheet falls back to text.
