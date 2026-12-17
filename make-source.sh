#!/usr/bin/env bash
# Makes the source archive to upload with a version on addons.mozilla.org (needed
# because df/df_bg.wasm is compiled). Built from the last commit.
# Usage: ./make-source.sh [output.zip]
set -euo pipefail
cd "$(dirname "$0")"
VERSION=$(python3 -c "import json; print(json.load(open('manifest.json'))['version'])")
OUT="${1:-web-ext-artifacts/music-remover-$VERSION-source.zip}"
mkdir -p "$(dirname "$OUT")"
git archive --format zip -o "$OUT" HEAD
ls -la "$OUT"
