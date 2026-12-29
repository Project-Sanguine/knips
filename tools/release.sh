#!/usr/bin/env bash
# Builds everything a release consists of into dist/: tools/release.sh
# The same source gives the same files, byte by byte, with the same versions of the tools.
set -euo pipefail
cd "$(dirname "$(realpath "$0")")/.."
export LC_ALL=C TZ=UTC
umask 022

version=$(node -p "require('./extension/manifest.json').version")
rm -rf dist
package=dist/knips-linux-x86_64
mkdir -p "$package"

npm run --silent build
# "generic" also runs on processors from before 2013.
(cd host && BLOOD_CPU=generic BLOOD_OBJ_CACHE=0 BLOOD_CC="$PWD/../tools/cc.sh" blood build --frozen -o "../$package/knips-host")
[[ $("$package/knips-host" --version) == "$version" ]] || { echo "The host has another version than the extension, $version" >&2; exit 1; }
needs=$(objdump -T "$package/knips-host" | grep -o 'GLIBC_[A-Z0-9_.]*' | sort -Vu | tail -1)
[[ $(printf 'GLIBC_2.34\n%s\n' "$needs" | sort -V | tail -1) == GLIBC_2.34 ]] || { echo "The host needs $needs" >&2; exit 1; }

cp -r install.sh extension docs {README,PRIVACY,SECURITY,CHANGELOG,CONTRIBUTING}.md LICENSE THIRD-PARTY.txt "$package"
rm -r "$package"/docs/images/store "$package"/docs/STORES.md
rm "$package"/extension/options.* # These are the settings of the store packages.
cp -r extension dist/chrome
cp -r extension dist/firefox
cp LICENSE THIRD-PARTY.txt dist/chrome
cp LICENSE THIRD-PARTY.txt dist/firefox
tools/reader.sh dist/chrome/reader.wasm
chmod 644 dist/chrome/reader.wasm
cp dist/chrome/reader.wasm dist/firefox
rm dist/{chrome,firefox}/setup.{html,js} # Without the host program there is nothing to set up. options.html uses the CSS.
node tools/manifests.mjs dist

find dist -exec touch -d @0 {} +
tar --sort=name --owner=0 --group=0 --numeric-owner -C dist -c knips-linux-x86_64 | gzip -n > dist/knips-linux-x86_64.tar.gz
for browser in chrome firefox; do
	(cd "dist/$browser" && find . -type f | sort | zip -qX "../knips-$browser-$version.zip" -@)
done
(cd dist && sha256sum -- *.tar.gz *.zip | tee SHA256SUMS)
