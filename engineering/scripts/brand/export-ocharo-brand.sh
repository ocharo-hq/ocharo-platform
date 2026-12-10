#!/usr/bin/env bash
# Exports the Ocharo artwork from the SVG masters in product/brand/masters/: the product icons, each app's favicon.svg
# and splash wordmarks, and the rasters a platform without SVG needs (favicon PNG fallbacks, iOS touch icon) plus the
# guide's review sheet.
# Usage: export-ocharo-brand.sh [out-root]
# Without out-root it overwrites the committed files, here and in the sibling ocharo-marketing; with one it writes the
# same repository paths under out-root, and the marketing ones under ../ocharo-marketing beside it.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../../.." && pwd)"
out_root="${1:-$repo}"
mkdir -p "$out_root"

node "$here/render-ocharo-brand.mjs" "$repo" "$(cd "$out_root" && pwd)"
