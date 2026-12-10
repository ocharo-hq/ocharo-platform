#!/usr/bin/env bash
# Replays the Ocharo artwork into a temporary directory and checks it against the repository: the SVG build and the
# product icon SVGs byte for byte, every raster export by its decoded RGBA pixels, in this repository and in the
# sibling ocharo-marketing. Exits non-zero on any difference.
# Usage: verify-ocharo-brand.sh
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../../.." && pwd)"
work="$(mktemp -d "${TMPDIR:-/tmp}/ocharo-brand.XXXXXX")"
trap 'rm -rf -- "$work"' EXIT
status=0

python3 "$here/build-ocharo-svg.py" "$repo/product/brand/logo-family/draft-2026-10-01-v4/source/approved-master.png" \
  "$work/svg" > /dev/null
for master in product/brand/masters/ocharo-symbol.svg product/brand/masters/ocharo-wordmark.svg \
  product/brand/masters/favicon.svg; do
  if cmp -s "$work/svg/$(basename "$master")" "$repo/$master"; then
    echo "same bytes   $master"
  else
    echo "DIFFERS      $master"
    status=1
  fi
done

# The replay keeps the repository's name, so the sibling ocharo-marketing paths land beside it under export/.
replay="$work/export/$(basename "$repo")"
node "$here/render-ocharo-brand.mjs" "$repo" "$replay" > /dev/null
python3 - "$repo" "$replay" << 'PY' || status=1
import os
import sys
from PIL import Image

repo, replay = sys.argv[1:3]
failed = False
for root, _, names in sorted(os.walk(os.path.dirname(replay))):
    for name in sorted(names):
        path = os.path.relpath(os.path.join(root, name), replay)
        if not os.path.exists(os.path.join(repo, path)):
            failed = True
            print(f'MISSING      {path}')
            continue
        if name.endswith('.svg'):
            with open(os.path.join(replay, path), 'rb') as a, open(os.path.join(repo, path), 'rb') as b:
                same = a.read() == b.read()
            failed = failed or not same
            print(f'{"same bytes" if same else "DIFFERS":<13}{path}')
            continue
        fresh = Image.open(os.path.join(replay, path)).convert('RGBA')
        committed = Image.open(os.path.join(repo, path)).convert('RGBA')
        if fresh.size == committed.size and fresh.tobytes() == committed.tobytes():
            print(f'same pixels  {path}  {fresh.size[0]}x{fresh.size[1]}')
            continue
        failed = True
        if fresh.size != committed.size:
            print(f'DIFFERS      {path}  size {committed.size} -> {fresh.size}')
            continue
        deltas = [max(abs(a - b) for a, b in zip(p, q)) for p, q in zip(fresh.getdata(), committed.getdata())]
        print(f'DIFFERS      {path}  {sum(d > 0 for d in deltas)} pixels, max channel delta {max(deltas)}')
sys.exit(1 if failed else 0)
PY

exit "$status"
