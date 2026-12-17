#!/usr/bin/env bash
# Uploads this version to addons.mozilla.org for signing, then runs
# download-signed.mjs, which (once approved) keeps the signed file as
# web-ext-artifacts/music-remover-<version>.xpi (not in git), tags v<version>
# and makes the GitHub release with that file attached.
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

# web-ext's own download is ignored: download-signed.mjs asks AMO whether the
# version is approved and, if so, downloads it, tags it and makes the GitHub
# release. An unlisted version is approved right away; a listed one waits for
# Mozilla's review (hours to days), so don't wait long here: run
# `node download-signed.mjs` again once it is approved.
npx -y web-ext sign --channel="$CHANNEL" --artifacts-dir "$TMP/out" --approval-timeout 120000 ${EXTRA[@]+"${EXTRA[@]}"} \
  || echo "(web-ext stopped with an error; asking AMO whether the version arrived)"
node download-signed.mjs
