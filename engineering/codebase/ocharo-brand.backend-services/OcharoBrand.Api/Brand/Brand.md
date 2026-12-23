# Brand

*Last updated: 2026-12-23*

The brand routes: the private editor API, the public kit, request bodies, error-to-status mapping, the 503 while the
retired SQLite store waits, and `Import/`, the `import-sqlite` verb.

The public kit takes 600 requests a minute from one address, then answers `429`; `RateLimits:Policies:public-kit` changes
it. An IPv6 visitor is its whole /64 (`BrandVisitorNetworkMiddleware`); an IPv4 or IPv4-mapped address is counted alone.
A browser on another origin may send `X-Ocharo-App`: the preflight is answered for `/api/public`.

API responses are `no-store` unless an endpoint sets its own caching. The public feed and media send
`Access-Control-Allow-Origin: *`, so every Ocharo app (Catalogue, Marketing, Blog, Studio) reads them, and embeds logos,
media and tokens as images, stylesheets and social cards.

A known app that sends `X-Ocharo-App: catalogue` (or `?app=`) appears on the consumers panel; any other name is
ignored. Stable logo URLs follow publishes and appearances; media URLs are immutable.
