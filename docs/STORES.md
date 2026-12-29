# Store listings (drafts)

Nothing here has been submitted. Check the rules of each store again before submitting.

## Single purpose

Save web pages that the user chooses as Markdown notes in a folder on their computer.

## Short description

Save the current web page as a clean Markdown note in your Obsidian vault with one click.

(Under 132 characters.)

## Long description

The point about "Save many links …" is only for Chrome, the package for Firefox does not have it.

knips saves the web page you are looking at as a Markdown note in Obsidian, with one click or Alt+Shift+K.

- You only need Obsidian on your computer. Notes go to the folder Clippings of the vault you used last.
- In the options you can choose another vault, another folder and the tags of new notes.
- The first time, the browser asks whether it may open Obsidian. Tick "Always allow" and it does not ask again.
- If text is selected, only the selection is saved.
- A video on YouTube is saved with its transcript, if it has one.
- With "Preview and open in Obsidian" in the menu of the button you can change name and text before saving.
- "Save many links …" in the same menu saves the pages of a list of links. The browser asks for access to all
  websites when you start, and knips gives it back at the end.

knips has no server, and its developers receive nothing from your use of it. Privacy policy:
https://github.com/Project-Sanguine/knips/blob/main/PRIVACY.md

knips is an independent project and does not belong to Obsidian. So far it has been tested on Linux, not yet on
Windows and macOS.

## Justification of permissions

| Permission | Why |
|---|---|
| `activeTab` | Read the page of the current tab after you click the button, use the shortcut or the preview. It gives no access to other sites. |
| `scripting` | Run the script that reads that page. |
| `clipboardWrite` | Pass long notes to Obsidian, which reads them from the clipboard. |
| `contextMenus` | The entries "Preview and open in Obsidian" and "Save many links …" in the menu of the button. |
| `storage` | Remember on this computer whether the preview is on, and the vault, folder and tags from the options. |
| Access to all websites (optional host permission, not in the Firefox package) | Only for "Save many links …": the links of the user can lead to any website, and nobody clicks the button on each page. The browser asks when the user starts an import. knips gives the access back when the import ends. |

The installation asks for no host permissions; the one above is optional. The store packages do not ask for
`nativeMessaging`. All code is in the package; knips loads no code from the network.

The content security policy allows `wasm-unsafe-eval`, because `reader.wasm` in the package reads the pages. It is
WebAssembly (a compiled program that the browser runs), has no access to network or files, and only gets the page and
the time zone.

## Data usage answers (Chrome)

- Collected or processed: **web history** (the address of the pages you save) and **website content** (their
  content). It goes to Obsidian on your computer. On some websites the request for more content goes to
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
5. Optional: right-click the red drop, choose "Save many links …", paste two links, click "Find links", choose a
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
4. `tools/reader.sh FILE.wasm` compiles `reader.wasm`. It needs Blood 0.0.26 and `wasm-ld` (part of LLVM).
5. `node tools/manifests.mjs FOLDER` writes the manifest of the store packages; `tools/release.sh` does all of
   it and also builds the host program, which is not part of the add-on.

The build was only run on Linux x86-64. That Mozilla's reviewer machine (Ubuntu on ARM64) gives the same bytes
is not verified.
