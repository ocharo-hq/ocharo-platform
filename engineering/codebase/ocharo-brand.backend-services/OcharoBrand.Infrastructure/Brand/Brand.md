# Brand

*Last updated: 2026-12-23*

The brand domain's handlers, draft and public-kit services, one validator per command and the document mapper.

`Caching/` holds what this replica remembers for the anonymous feed:

- `PublicKitCache` -- the latest kit, up to 30 seconds and never past an appearance's start or end; a publish and an
  appearance write clear it, and another replica sees them within those 30 seconds
- `PublicMediaLinkCache` -- a public image's WoD Files link, 5 minutes
- `ConsumerTouchTracker` -- each app's last recorded read, so one app costs at most one write a minute per release

An upload is a PNG, JPEG or WebP of one frame, up to 20 megapixels and 8192 pixels a side. One over either of those is
refused with `brandCode` `image_dimensions_too_large` (400), so the page can say the limit. A GIF is refused by its type
(415); an animated PNG or WebP and a damaged file are asked for as a complete single frame (400).

An image becomes public once a release or a started appearance shows it (`media_blobs.disclosed_at`) and stays public,
since apps keep its address.

- an appearance overrides only its own slots' files, never overlaps another scheduled one, and changes only from the
  revision its editor opened
- stable logo URLs resolve in `PublicBrandService`, so one publish or scheduled appearance changes the logo everywhere
  those URLs are embedded
- `tokens.css` carries the `--ocharo-{key}` colours and the two type stacks; every app links it, so no free text, not even
  the brand's name, enters it

`BrandSeeder` seeds an empty brand from Maftuna's recorded brand decisions (spelling rule, card copy, handles, palette)
and the approved logo files, then publishes release 1 so every app has a kit to read. Unknown facts (phone, taglines) stay
empty. A folder whose logos cannot fill a release stops the boot before anything is stored, so the next boot answers the
same; a folder with no logo at all seeds a bare draft.
