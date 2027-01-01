# Store listings

An early 1.9.0 was submitted to both stores on 2026-12-29. These texts are for 1.9.1. Check the rules of each store again before submitting.

## Single purpose

Save web pages that the user chooses as Markdown notes in a folder on their computer.

## Name and short description

Both are in the packages, see `tools/manifests.mjs`.

knips: Web Clipper for Obsidian

Clip articles, selected text and YouTube transcripts to Obsidian in one click. Search the full text in your Markdown notes.

(Chrome allows 75 and 132 characters.)

## Long description

This is the text for Chrome. The one for Firefox is in `store-firefox.txt`, without what the package for Firefox does not have:
"Save directly", "Save many links …" and playlists. Change both.

```text
One paragraph worth keeping? Select it and click the red drop. You’ll find it in Obsidian as a Markdown note, complete with a link back to the page.

Want the whole article? Click without selecting anything. knips keeps headings, links and code, so you can pick up where you left off.

Remember the quote but forgot the video? Clip a YouTube video with an available transcript. Later, type a few words into Obsidian search to find the exact line.

Still got that “Read later” folder?
Export your bookmarks as HTML and choose “Save many links” in knips. Pick the folders you want and keep their structure. You can also paste a list of URLs.

For a YouTube course, open the playlist and click the drop. Each available transcript gets its own note.

Your first clip
Click the drop or press Alt+Shift+K. Allow your browser to open Obsidian the first time. Look in the Clippings folder of your last used vault.

Choose a different vault or folder in the extension options, set your own tags and template, or turn on preview to edit a note before saving.

Prefer to keep Obsidian closed? Turn on “Save directly” and choose a folder. knips writes the Markdown file there.

Privacy
For a single clip, knips reads the tab you choose. “Save many links” asks for access to all websites and gives it back when the import ends.

knips is free and open source. No account, ads or analytics. Some clips request extra content from the original site. For posts on X, knips may also contact third-party services.
https://github.com/Project-Sanguine/knips/blob/main/PRIVACY.md

knips is an independent project with no affiliation to Obsidian.

Questionable medical practices. Excellent Markdown.
```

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
| Screenshot, at least 1, up to 5 | 1280x800 or 640x400, square corners | All five in `docs/images/store`, in their order: `1-click.png`, `2-video.png`, `3-preview.png`, `4-links.png`, `5-options.png` |
| Small promo tile (optional) | 440x280 | `docs/images/store/tile.png` |
| Marquee (optional) | 1400x560 | `docs/images/store/marquee.png` |
| Firefox screenshots | 1280x800 recommended | The same without `4-links.png` |

The pages and folders in them are made up. `node tools/pictures.mjs stores` makes them again.

## Submitting from GitHub

`.github/workflows/stores.yml` does it when somebody starts it, never by itself:

| Command | What it does |
|---|---|
| `gh workflow run stores.yml -f action=status` | Says which version is public and which one waits. Changes nothing. |
| `gh workflow run stores.yml -f action=submit -f tag=v1.9.2` | Sends the packages of this published release to both stores, for Firefox with the source. `-f store=chrome` or `-f store=firefox` for one. |
| `gh workflow run stores.yml -f action=listing` | Sends name, summary and `store-firefox.txt` to Firefox, if they changed. |
| `gh workflow run stores.yml -f action=cancel` | Takes back the version that Chrome is still reviewing. |

Texts, pictures and the answers about data can only be changed on the website of Chrome, and so far the pictures of Firefox too.

The repository that runs it needs:

- Firefox: the secrets `AMO_KEY` and `AMO_SECRET` from https://addons.mozilla.org/developers/addon/api/key/
- Chrome: the variables `CHROME_PROVIDER` and `CHROME_ACCOUNT` (a Google service account that trusts this repository, without a key)
  and `CHROME_PUBLISHER`. The address of the service account is entered in the Developer Dashboard under Account.

## Source code for review (Firefox)

`clip.js` is bundled and minified with esbuild and `reader.wasm` is compiled from `host/`, so Mozilla asks for the source.

1. Node 24.5 or newer and npm.
2. `npm ci`
3. `npm run build`, which writes `extension/clip.js`.
4. `tools/store.sh FOLDER` downloads the one Blood package that is used, compiles `reader.wasm` and writes the content of the
   store packages into `FOLDER/chrome` and `FOLDER/firefox`. This needs Blood 0.0.30 and `wasm-ld` (part of LLVM).

`tools/release.sh` does all of it and also builds the host program, which is not part of the add-on.

The build was only run on Linux x86-64. That Mozilla's reviewer machine (Ubuntu on ARM64) gives the same bytes
is not verified.
