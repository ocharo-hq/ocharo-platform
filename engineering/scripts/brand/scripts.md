# Brand scripts

*Last updated: 2026-11-27*

The Ocharo logo's SVG masters and every file exported from them; the guide is
[product/brand/brand.md](../../../product/brand/brand.md).

- `build-ocharo-svg.py` — builds `product/brand/masters/{ocharo-symbol,ocharo-wordmark,favicon}.svg`: the symbol
  constructed from fitted parameters, the wordmark outlined from the v4 approved master. Python 3 with Pillow.
- `ocharo_outline.py` — the outliner `build-ocharo-svg.py` imports: traces ink contours, straightens near-straight runs.
- `render-ocharo-brand.mjs` — writes the product icons, each app's `favicon.svg` and splash wordmarks, and renders
  every raster (favicon PNG fallbacks, iOS touch icons, review sheet) in Playwright Chromium; covers the four Platform
  apps and Marketing's web, editorial and Blog.
- `export-ocharo-brand.sh [out-root]` — runs the renderer over the repository, or into `out-root`.
- `verify-ocharo-brand.sh` — replays the build and the export into a temporary directory and compares: SVGs byte for
  byte, rasters by decoded pixels; exits non-zero on any difference.

Frontend deploy: `ocharo-brand.frontend-services/scripts/deploy.mjs`.
