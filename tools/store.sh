#!/usr/bin/env bash
# Builds the versions for the stores as folders: tools/store.sh [FOLDER]
# Without a folder it is the one for trying things out, build/store. It is changed in place, so after another run the
# reload button in the list of extensions is enough.
set -euo pipefail
cd "$(dirname "$(realpath "$0")")/.."
out=${1:-build/store}
mkdir -p "$out/chrome" "$out/firefox"

[[ $# -gt 0 ]] || npm run --silent build
(cd host && blood pkg fetch) # The build is --frozen, so it does not download the package "html" itself.
tools/reader.sh "$out/reader.wasm"
chmod 644 "$out/reader.wasm"
for browser in chrome firefox; do
	cp "$out/reader.wasm" "$out/$browser"
	cp -r extension/. LICENSE THIRD-PARTY.txt "$out/$browser"
	rm "$out/$browser"/setup.{html,js} # Without the host program there is nothing to set up. options.html uses the CSS.
done
rm "$out/reader.wasm"
node tools/manifests.mjs "$out" "${1:+release}"
