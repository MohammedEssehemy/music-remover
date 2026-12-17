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

# A listed version waits for Mozilla's review (hours to days), so don't wait long:
# once it is approved, `node download-signed.mjs` fetches the signed file.
if ! npx -y web-ext sign --channel="$CHANNEL" --artifacts-dir "$TMP/out" --approval-timeout 120000 ${EXTRA[@]+"${EXTRA[@]}"}; then
  ls "$TMP"/out/*.xpi >/dev/null 2>&1 || {
    echo
    echo "If the upload went through and only the approval wait ran out, that is normal for a listed version."
    echo "Once it is approved, run: node download-signed.mjs"
    exit 1
  }
fi

XPI="$(ls "$TMP"/out/*.xpi | head -1)"
rm -f web-ext-artifacts/*.xpi
mv "$XPI" web-ext-artifacts/music-remover-latest.xpi
ls -la web-ext-artifacts/music-remover-latest.xpi
