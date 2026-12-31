# Store listings

An early 1.9.0 was submitted to both stores on 2026-12-29. These texts are for 1.9.1. Check the rules of each store again before submitting.

## Single purpose

Save web pages that the user chooses as Markdown notes in a folder on their computer.

## Name and short description

Both are in the packages, see `tools/manifests.mjs`.

knips: Web Clipper for Obsidian

Save web pages, selections and YouTube transcripts as Markdown notes in your Obsidian vault with one click.

(Chrome allows 75 and 132 characters.)

## Long description

The points about "Save directly" and "Save many links …", and the sentence 'Only "Save many links" needs more …', are only for Chrome, the package for Firefox does not have them.

knips is a web clipper for Obsidian. One click on the red drop, or Alt+Shift+K, and the page is a Markdown note in
your vault. No second click. knips can only read the page you click on, not every website you visit. Only
"Save many links" needs more, and the browser asks you first.

- You only need Obsidian on your computer. Notes go to the folder Clippings of the vault you used last.
- In the options you can choose another vault, another folder, and the name, tags and template of new notes.
- With "Save directly" in the options the note goes straight into a folder you choose, without opening the app.
- The first time, the browser asks whether it may open Obsidian. Tick "Always allow" and it does not ask again.
- If text is selected, the note only has the selection.
- A video on YouTube becomes a note with its transcript, if it has one.
- With "Preview and open in Obsidian" in the menu of the button you can change name, text and folder before saving, or copy or download the note instead.
- "Copy to clipboard" and "Download as file" are also in the menu of a right click on the page.
- "Save many links …" in the same menu saves the pages of a list of links. The browser asks for access to all
  websites when you start, and knips gives it back at the end.

knips has no server, and its developers receive nothing from your use of it. Privacy policy:
https://github.com/Project-Sanguine/knips/blob/main/PRIVACY.md

knips is an independent project and does not belong to Obsidian. So far it has been tested on Linux,
Windows 11 and macOS 26.

## Justification of permissions

| Permission | Why |
|---|---|
| `activeTab` | Read the page of the current tab after you click the button, use the shortcut, the preview or an entry of knips in a menu. It gives no access to other sites. |
| `scripting` | Run the script that reads that page, and copy or download the note there. |
| `clipboardWrite` | Pass long notes to Obsidian, which reads them from the clipboard, and copy a note if the user chooses "Copy to clipboard". |
| `contextMenus` | The entries "Preview and open in Obsidian" ("Preview before saving" if knips saves directly) and "Save many links …" in the menu of the button, "Copy to clipboard" and "Download as file" there and in the menu of the page. |
| `storage` | Remember on this computer whether the preview is on, the vault, folder, name, tags and template from the options, and whether knips saves directly. |
| Access to all websites (optional host permission, not in the Firefox package) | Only for "Save many links …": the links of the user can lead to any website, and nobody clicks the button on each page. The browser asks when the user starts an import. knips gives the access back when the import ends. |

The installation asks for no host permissions; the one above is optional. The store packages do not ask for
`nativeMessaging`. All code is in the package; knips loads no code from the network.

The content security policy allows `wasm-unsafe-eval`, because `reader.wasm` in the package reads the pages and fills the template. It is
WebAssembly (a compiled program that the browser runs), has no access to network or files, and only gets the page, the
template, the time and the time zone.

## Data usage answers (Chrome)

- Collected or processed: **web history** (the address of the pages you save) and **website content** (their
  content). It goes to Obsidian on your computer, or into a folder the user chose, or if the user asks for it to the clipboard or the downloads. On some websites the request for more content goes to
  that website, and for some posts on X to `api.fxtwitter.com` or `publish.twitter.com`, see
  [PRIVACY.md](../PRIVACY.md).
- None of: personally identifiable information, health, financial, authentication, personal communications,
  location, user activity. A page you save can contain any of these; knips does not look for them.
- Certify: no selling to third parties, no use unrelated to the single purpose, no use for creditworthiness.
- Privacy policy: https://github.com/Project-Sanguine/knips/blob/main/PRIVACY.md

Firefox: required data collection permissions `browsingActivity` and `websiteContent`.

## Instructions for reviewers

1. Install Obsidian from https://obsidian.md and create a vault.
2. Install the extension, open any article and click the red drop.
3. Allow the browser to open Obsidian. The note is in the folder Clippings.
4. Optional: right-click the red drop and open the options of the extension. Enter another folder, save, and click the
   red drop on another article. The note is in that folder.
5. Optional, Chrome: choose "Save directly" in the options, choose a folder, click Allow and answer "Allow on every visit".
   The next click on the red drop writes the note into that folder.
6. Optional: right-click the red drop, choose "Save many links …", paste two links, click "Find links", choose a
   folder and click Start. The browser asks for access to all websites. After the import the extension does not have it any more.

## Graphics

| Graphic | Size | State |
|---|---|---|
| Icon in the package | 128x128 PNG (art 96x96, 16 px transparent edge) | `extension/icon128.png`; the drawing is 118x102, larger than the 96x96 Chrome suggests |
| Screenshot, at least 1, up to 5 | 1280x800 or 640x400, square corners | `docs/images/store/1-preview.png`, `2-links.png`, `3-options.png` |
| Small promo tile (optional) | 440x280 | `docs/images/store/tile.png` |
| Marquee (optional) | 1400x560 | `docs/images/store/marquee.png` |
| Firefox screenshots | 1280x800 recommended | `1-preview.png` and `3-options.png`, without `2-links.png` |

The pages and folders in them are made up. `node tools/pictures.mjs` makes them again.

## Source code for review (Firefox)

`clip.js` is bundled and minified with esbuild and `reader.wasm` is compiled from `host/`, so Mozilla asks for the source.

1. Node 24.2 or newer and npm.
2. `npm ci`
3. `npm run build`, which writes `extension/clip.js`.
4. `tools/store.sh FOLDER` downloads the one Blood package that is used, compiles `reader.wasm` and writes the content of the
   store packages into `FOLDER/chrome` and `FOLDER/firefox`. This needs Blood 0.0.28 and `wasm-ld` (part of LLVM).

`tools/release.sh` does all of it and also builds the host program, which is not part of the add-on.

The build was only run on Linux x86-64. That Mozilla's reviewer machine (Ubuntu on ARM64) gives the same bytes
is not verified.
