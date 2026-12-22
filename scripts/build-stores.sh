#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST="$ROOT/dist"
VERSION="$(node -e "console.log(JSON.parse(require('fs').readFileSync('$ROOT/manifest.json','utf8')).version)")"

rm -rf "$DIST"
mkdir -p "$DIST/stage-chrome" "$DIST/stage-firefox"

COMMON_ITEMS=(
  _locales
  background
  content
  icons
  options
  popup
  shared
  managed_schema.json
)

for item in "${COMMON_ITEMS[@]}"; do
  cp -r "$ROOT/$item" "$DIST/stage-chrome/"
  cp -r "$ROOT/$item" "$DIST/stage-firefox/"
done

cp "$ROOT/manifest.json" "$DIST/stage-chrome/manifest.json"
cp "$ROOT/manifest.firefox.json" "$DIST/stage-firefox/manifest.json"

(cd "$DIST/stage-chrome" && zip -qr "$DIST/pacespeed-chrome-v${VERSION}.zip" .)
(cd "$DIST/stage-firefox" && zip -qr "$DIST/pacespeed-firefox-v${VERSION}.zip" .)

rm -rf "$DIST/stage-chrome" "$DIST/stage-firefox"

echo "Pacotes prontos:"
ls -lh "$DIST"/*.zip
