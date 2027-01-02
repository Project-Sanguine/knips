#!/usr/bin/env bash
# Installs the host program of knips and tells the browsers about it.
# In a release package the program lies beside this file; in the source it is built first.
# "./install.sh --remove" undoes it.
set -euo pipefail
cd "$(dirname "$(realpath "$0")")"

# Browsers start the program only for these extensions. The first id follows from "key" in
# extension/manifest.json; a store gives its own, which is added here.
chrome_ids=(hehhmpidackgooficpajjdbhdalecgll)
firefox_id='{0dc90022-917b-4e66-a2af-7b809438de0d}'

share=${XDG_DATA_HOME:-$HOME/.local/share}/knips
program=$share/knips-host
config=${XDG_CONFIG_HOME:-$HOME/.config}

# Only where the browser has been used: nobody needs folders of browsers that are not there.
chromes=()
for browser in chromium google-chrome{,-beta,-unstable} BraveSoftware/Brave-{Browser,Origin}{,-Beta,-Nightly} vivaldi microsoft-edge{,-beta,-dev} opera; do
	[[ -d $config/$browser ]] && chromes+=("$config/$browser/NativeMessagingHosts/knips.json")
done
# Opera looks for programs only in the folder of Chrome.
[[ -d $config/opera && ! -d $config/google-chrome ]] && chromes+=("$config/google-chrome/NativeMessagingHosts/knips.json")
firefoxes=()
# Newer versions of Firefox keep profiles in the second folder, but look for programs only in the first.
[[ -d $HOME/.mozilla || -d $config/mozilla ]] && firefoxes+=("$HOME/.mozilla/native-messaging-hosts/knips.json")

if [[ $# -gt 0 && $* != --remove ]]; then
	echo "Install or update: ./install.sh    Remove: ./install.sh --remove" >&2
	exit 2
fi

if [[ ${1:-} == --remove ]]; then
	rm -f "$program" "${chromes[@]}" "${firefoxes[@]}"
	rm -rf "$share/extension"
	rmdir --ignore-fail-on-non-empty "$share" 2>/dev/null || true
	echo "The host program is removed. Your notes and the settings in $HOME/.config/knips stay."
	echo "Now remove the extension in the browser."
	exit
fi

if [[ ${#chromes[@]} -eq 0 && ${#firefoxes[@]} -eq 0 ]]; then
	echo "Found no browser in $config. Start your browser once, then run this again." >&2
	echo "Browsers from Flatpak and Snap cannot start other programs, so knips does not work there." >&2
	exit 1
fi

fresh=knips-host
extension=$share/extension
if [[ ! -e $fresh ]]; then
	mkdir -p build
	(cd host && blood build -o ../build/knips-host)
	fresh=build/knips-host
	extension=$PWD/extension
fi
if ! version=$("./$fresh" --version); then
	echo "The host program does not run here. It needs Linux on x86-64 with glibc 2.34 or newer." >&2
	exit 1
fi

# Moved into place in one step, so that a click during an update meets the old or the new program.
mkdir -p "$share"
install "$fresh" "$program.new"
mv -f "$program.new" "$program"
if [[ $extension != "$PWD/extension" ]]; then
	# The browser keeps loading the extension from this folder, the package can be deleted.
	rm -rf "$extension.new"
	cp -r extension "$extension.new"
	rm -rf "$extension"
	mv "$extension.new" "$extension"
fi

# Usage: register FILE KEY ID ...
register() {
	local file=$1 key=$2 ids
	shift 2
	ids=$(printf ', "%s"' "$@")
	mkdir -p "$(dirname "$file")"
	cat > "$file" <<-JSON
		{
			"name": "knips",
			"description": "Saves web pages as notes",
			"path": "$program",
			"type": "stdio",
			"$key": [${ids:2}]
		}
	JSON
}
origins=("${chrome_ids[@]/#/chrome-extension://}")
for file in "${chromes[@]}"; do register "$file" allowed_origins "${origins[@]/%//}"; done
for file in "${firefoxes[@]}"; do register "$file" allowed_extensions "$firefox_id"; done

echo "The host program $version is installed for:"
for file in "${chromes[@]}"; do dirname "$(dirname "$file")" | sed 's/^/  /'; done
[[ ${#firefoxes[@]} -eq 0 ]] || echo "  Firefox, but there is no extension for it yet that works with this program"
[[ ${#chromes[@]} -gt 0 ]] || exit 0
echo
echo "Now add the extension, once per browser:"
echo "  1. Open chrome://extensions and turn on \"Developer mode\" at the top right."
echo "  2. Click \"Load unpacked\" and choose this folder: $extension"
echo "A page opens and asks where your notes go."
echo "After an update, click the reload button of knips on chrome://extensions instead."
