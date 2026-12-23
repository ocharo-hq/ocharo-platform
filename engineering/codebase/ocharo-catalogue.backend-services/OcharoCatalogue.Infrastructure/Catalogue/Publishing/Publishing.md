# Publishing

*Last updated: 2026-12-23*

Handlers, validators and services for the releases of catalogue designs: preparation, publication and withdrawal; and
the public feed, which shows the live [product release](../ProductReleases/ProductReleases.md).

## Preparation

- The uploaded form waits on disk. One preparation at a time opens its artifacts, each in turn: the check, the hash and
  the store read the file as a stream, so no artifact and no set of them stands in memory whole.
- A page image is decoded to prove it is complete, up to 32 megapixels or 128 MB of pixels, and freed before the next.
- The database takes the bytes an earlier release does not already hold; WoD Files gets its uploads the same way.

- A release keeps why it left each product out: `not_active`, `language_not_approved`, `no_active_image` or
  `open_question`, the first that applies.

## Review

- Members read a prepared release and its files before it is published, so an owner publishes what an editor prepared.
- `isOutdated` is the check a publish makes: the design, one of its products or the settings were saved since.
  `isCurrent` says the public reader serves the release now; a design may have one per language.

## Files

- `ReleaseAssetService` opens every release file as a stream, for the public reader and for members, with ranges, an
  entity tag and `HEAD`. A file in WoD Files is a redirect to its short link instead.

## Page previews

- WoD Files makes the previews of the page images it holds. `PagePreviewStore` makes them for images the database
  holds, on the first request, and keeps each under `page-previews/` in the blob folder: a page is decoded once.
- Two pages are decoded at once and 32 requests wait. One more answers 429 with `Retry-After`, never a decode.
- The kept name holds the preview size, so a changed `Catalogue:PreviewSize` makes new previews.

## Publication

- A design keeps the languages it published before on the address they had, until it is withdrawn. Another design that
  publishes there answers 409 and names the design that holds the address.
- Published again, a release names the last time and person, and keeps the first ones beside them once there are two.
  The public reader shows the first time.
