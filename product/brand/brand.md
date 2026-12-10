# Brand

*Last updated: 2026-11-27*

Product notes of the adopted Ocharo Brand companion: context, surfaces, logo family and marketing, and the guide of the
Ocharo logo: its vector masters and every file exported from them.

- [context.md](context.md) — product context of Ocharo Brand.
- [product.md](product.md) — surfaces and rules of Ocharo Brand.
- [features/features.md](features/features.md) — feature list; points to implementation state.
- [flows/flows.md](flows/flows.md) — operator flows such as publishing a new logo.
- [marketing/marketing.md](marketing/marketing.md) — marketing surface notes.
- `logo-family/` — dated logo drafts (`draft-2026-10-01` to `-v4`), each with its own `logo-family.md`; raster
  history and the design source of the masters below.

## Masters

Vector: editable paths, no embedded bitmap, one `.ink` class whose fill reads `--ocharo-ink` (default `#20211E`).
Every icon, app file and raster below is exported from them
([WoW2 logo system](../../../../../../../../../conventions/design/identity/logo-system.md#masters)).

| File | Size | Mark | Source |
|---|---|---|---|
| `masters/ocharo-symbol.svg` | 2.0 KB, 1,024 frame | The italic O pierced by a needle, constructed: two rotated ellipses make the ring, a taper the needle, an ellipse its eye | Parameters fitted once to `logo-family/draft-2026-10-01-v4/source/compact-master.png` (1,254 × 1,254, sha256 `deeeedea…629d7e`, IoU 0.94), scaled 1,024 / 1,254 and centred |
| `masters/ocharo-wordmark.svg` | 4.3 KB, 1,010 × 380 | The approved script lettering "Ocharo", outlined | The ink of `logo-family/draft-2026-10-01-v4/source/approved-master.png` (1,536 × 1,024, sha256 `32f2efeb…bcd33e`) outlined at native size, no upscaling |
| `masters/favicon.svg` | 2.1 KB, 1,024 frame | The symbol, ink on a light tab strip and white on a dark one through its own `prefers-color-scheme` block | The symbol |

The script was drawn, not set in a font, so no editable lettering exists beside the outlines; the v4 approved master
stays its source.

## Icons

The product icons in `icons/`, each self-contained (fill written in, no style block):

| File | Size | Mark |
|---|---|---|
| `icons/short-colored-light.svg` | 2.0 KB | Symbol, ink `#20211E` |
| `icons/short-colored-dark.svg` | 2.0 KB | Symbol, white |
| `icons/full-colored-light.svg` | 4.2 KB | Wordmark, ink `#20211E` |
| `icons/full-colored-dark.svg` | 4.2 KB | Wordmark, white |

## App files

| Files | Apps | Source |
|---|---|---|
| `public/favicon.svg` | Events, Brand, Catalogue, Desk (`brand-workspace`); Marketing web and editorial | `masters/favicon.svg`, copied |
| `public/brand/ocharo-wordmark-{ink,reverse}.svg` | Events, Brand, Catalogue (the splash) | Wordmark, ink / white |
| `public/ocharo-wordmark-{ink,reverse}.svg` | Marketing web and editorial (the splash) | Wordmark, ink / white |
| `public/assets/och-logo.svg` | Marketing Blog (the header) | Wordmark, ink |

## Rasters

Only where a platform reads no SVG, each exported from a master and never edited by hand:

| File | Size | Source | Reader |
|---|---|---|---|
| `public/favicon.png`, `favicon-dark.png` — Events, Brand, Catalogue, Desk | 32 × 32, transparent | `masters/favicon.svg`, light and dark scheme | Browsers without SVG tab icons |
| `public/favicon.png`, `favicon-dark.png` — Marketing web and editorial | 64 × 64, transparent | `masters/favicon.svg`, light and dark scheme | Browsers without SVG tab icons |
| `public/apple-touch-icon.png` — the six apps above | 180 × 180, opaque | `masters/ocharo-symbol.svg`, white at 144 px on `#20211E` | iOS home screen |
| `review/ocharo-review.png` | 360 × 128, opaque | Wordmark 40 px high, symbol at 16, 20, 24 and 32 px, on `#F5F1EA` and `#062A35` | This guide's review sheet |

Raster by design, outside this guide: the `logo-family/` drafts; Desk's card templates (`och-logo-*.png`); the Brand
releases Brand's Logos page shows; Marketing's promo video asset. Marketing's `apps/blog/public/assets/och-logo.png`
stays only as the Blog backend's seed image, whose media store takes rasters; its header draws `och-logo.svg`.

## Export

```sh
python3 engineering/scripts/brand/build-ocharo-svg.py \
  product/brand/logo-family/draft-2026-10-01-v4/source/approved-master.png product/brand/masters  # rebuild the masters
engineering/scripts/brand/export-ocharo-brand.sh             # rewrite every file above, here and in ../ocharo-marketing
engineering/scripts/brand/export-ocharo-brand.sh <out-root>  # write them under <out-root> instead
engineering/scripts/brand/verify-ocharo-brand.sh             # replay; SVGs byte for byte, rasters by decoded pixels
```

Runtime: Python 3 with Pillow (build, verify); Node 24 with `@playwright/test` Chromium, resolved from
`ocharo-catalogue.frontend-services/apps/web` (export). The scripts: [scripts/brand](../../engineering/scripts/brand/scripts.md).
