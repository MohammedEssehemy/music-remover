#!/usr/bin/env bash
# Signs the add-on on addons.mozilla.org and keeps the result as
# web-ext-artifacts/music-remover-latest.xpi (older signed files are removed).
# For a listed (public) version it also uploads the source archive, the listing
# text and the reviewer notes from store/.
#
# Usage:  WEB_EXT_API_KEY=... WEB_EXT_API_SECRET=... ./sign.sh [listed|unlisted]
set -euo pipefail
cd "$(dirname "$0")"
CHANNEL="${1:-listed}"
: "${WEB_EXT_API_KEY:?Set WEB_EXT_API_KEY (your AMO JWT issuer)}"
: "${WEB_EXT_API_SECRET:?Set WEB_EXT_API_SECRET (your AMO JWT secret)}"
[ -z "$(git status --porcelain)" ] || { echo "Commit your changes first: the source archive is made from the last commit."; exit 1; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
EXTRA=()
if [ "$CHANNEL" = listed ]; then
  ./make-source.sh "$TMP/source.zip"
  python3 store/amo-metadata.py > "$TMP/metadata.json"
  EXTRA=(--upload-source-code "$TMP/source.zip" --amo-metadata "$TMP/metadata.json")
fi

npx -y web-ext sign --channel="$CHANNEL" --artifacts-dir "$TMP/out" ${EXTRA[@]+"${EXTRA[@]}"}

XPI="$(ls "$TMP"/out/*.xpi 2>/dev/null | head -1 || true)"
if [ -z "$XPI" ]; then
  echo "Uploaded, but no signed file yet (still waiting for approval). Download it later from the Developer Hub."
  exit 0
fi
rm -f web-ext-artifacts/*.xpi
mv "$XPI" web-ext-artifacts/music-remover-latest.xpi
ls -la web-ext-artifacts/music-remover-latest.xpi
