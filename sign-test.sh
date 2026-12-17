#!/usr/bin/env bash
# Makes a signed test build of the current code, to install by hand (desktop or
# phone, see INSTALL-ar.md) while a store version waits for review:
#  1. picks the next free test version on addons.mozilla.org: the version in
#     manifest.json plus a fourth number (1.0.2 -> 1.0.2.1, 1.0.2.2, ...),
#  2. builds the package as usual, unpacks it in a temporary folder and sets that
#     version there only (the project folder is never changed),
#  3. signs it on the unlisted channel: signed automatically within minutes, not in
#     the store and not in the store's review queue,
#  4. saves it as web-ext-artifacts/music-remover-<version>.xpi (not in git),
#  5. tags the current commit v<version>, pushes, and makes a GitHub pre-release
#     marked as a test build, with the .xpi attached, as sign.sh does for store
#     versions (--no-release: stop after step 4).
# The next store version must be higher than the test builds: 1.0.3 after 1.0.2.x.
#
# Usage: WEB_EXT_API_KEY=... WEB_EXT_API_SECRET=... ./sign-test.sh [--no-release]
set -euo pipefail
NO_RELEASE=()
for arg in "$@"; do
  case "$arg" in
    --no-release) NO_RELEASE=(--no-release) ;;
    *) echo "Unknown option: $arg (only --no-release)" >&2; exit 1 ;;
  esac
done
cd "$(dirname "$0")"
: "${WEB_EXT_API_KEY:?Set WEB_EXT_API_KEY (your AMO JWT issuer)}"
: "${WEB_EXT_API_SECRET:?Set WEB_EXT_API_SECRET (your AMO JWT secret)}"

BASE="$(node -p "require('./manifest.json').version")"
VERSION="$(node amo-api.mjs next-test-version "$BASE")"
echo "Test build $VERSION (manifest.json says $BASE)"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
# The same files as a store build (web-ext-config.mjs decides), in a folder of their own.
npx -y web-ext build --artifacts-dir "$TMP" --filename package.zip >/dev/null
mkdir "$TMP/src" && unzip -q "$TMP/package.zip" -d "$TMP/src"
node -e '
  const fs = require("fs"), [file, from, to] = process.argv.slice(1);
  const text = fs.readFileSync(file, "utf8");
  const next = text.replace(`"version": "${from}"`, `"version": "${to}"`);
  if (next === text) throw new Error("version line not found in manifest.json");
  fs.writeFileSync(file, next);
' "$TMP/src/manifest.json" "$BASE" "$VERSION"

# web-ext's own download is ignored, as in sign.sh: download-signed.mjs fetches the
# file once AMO has signed it. Unlisted signing usually takes a few minutes.
npx -y web-ext sign --source-dir "$TMP/src" --channel=unlisted --artifacts-dir "$TMP/out" --approval-timeout 900000 \
  || echo "(web-ext stopped with an error; asking AMO whether the version arrived)"
node download-signed.mjs "$VERSION" --test ${NO_RELEASE[@]+"${NO_RELEASE[@]}"}
