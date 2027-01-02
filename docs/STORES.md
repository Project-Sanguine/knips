# Store listings

These texts are for 1.10.0. Check the rules of each store again before submitting.

## Single purpose

Save web pages that the user chooses as Markdown notes in a folder on their computer.

## Name and short description

Both are in the packages, see `tools/manifests.mjs`.

knips: Web Clipper for Obsidian

Save articles, selected text and available YouTube transcripts as Markdown notes in Obsidian. Preview and edit before saving.

(Chrome allows 75 and 132 characters.)

## Long description

This is the text for Chrome. The one for Firefox is in `store-firefox.txt`, without what the package for Firefox does not have:
saving in a folder with undo, "Save many links …" and playlists. Change both.

```text
Save a web article as a Markdown note in Obsidian. The headings, lists, links and code stay. The menus go.

If you only need one paragraph, select it first. Either way, the note includes a link back to the page.

YouTube

Remember a phrase from a video? When a transcript is available, you can save it with timestamps. Search for the phrase in Obsidian to see when it was said.

You can also open a YouTube playlist and click the red drop. Each video with an available transcript gets its own note. Playlists skip the preview and save to a folder you choose.

About that “Read later” folder.

Export your bookmarks as an HTML file. Right-click the red drop, choose “Save many links …” and pick the folders to import. You can keep the folder structure. If you already have a list of links, paste it instead of importing a file.

Your first note

After installation, choose where to save your notes.

• In a folder — Pick a folder on your computer. It can be inside your Obsidian vault. The app can stay closed.
• In Obsidian — The app opens to save the note. Allow Chrome to open it the first time you save.

Open an article and click the red drop in your toolbar. No red drop? Click the puzzle icon, then pin knips. Check the file name, text and destination in the preview, then click Save.

Prefer to save in one click? Right-click the red drop and untick “Preview before saving”.

When saving to a folder, you’ll see the file name and location after saving. To undo the last save, right-click the red drop before saving again or closing the browser. Undo permanently deletes the note if you haven’t edited it.

In Settings, choose a file name pattern, tags and a template for future notes.

Privacy

For a single clip, knips reads the tab you choose. “Save many links …” asks for access to all websites so it can read the pages you linked. It gives up that access when the import ends.

knips is free and open source. No account, ads or analytics.

Some pages need extra content from the original site. For posts on X, knips may also contact third-party services. See the privacy policy for details.
https://github.com/Project-Sanguine/knips/blob/main/PRIVACY.md

knips is an independent project with no affiliation to Obsidian.

Questionable medical practices. Excellent Markdown.
```

## Justification of permissions

| Permission | Why |
|---|---|
| `activeTab` | Read the page of the current tab after you click the button, use the shortcut, the preview or an entry of knips in a menu. It gives no access to other sites. |
| `scripting` | Run the script that reads that page, and copy or download the note there. |
| `clipboardWrite` | Pass notes to Obsidian, which reads them from the clipboard (every note on Windows and Mac, long ones on Linux), and copy a note if the user chooses "Copy to clipboard". |
| `contextMenus` | The entries "Preview before saving" (a check mark), "Save many links …" and "Undo: …" in the menu of the button, "Add to daily note", "Add to …" with the note from the options, "Copy to clipboard" and "Download as file" there and in the menu of the page. The package for Firefox has no "Save many links …" and no "Undo: …". |
| `storage` | Remember on this computer whether the preview is on, the vault, folder, name, tags, template, rules for websites and note to add to from the options, whether knips saves notes in a folder or in Obsidian and pictures with them, and whether its window after the first note was shown. Also the names of the notes saved last, for "Undo", until the next ones. Until the browser closes also the note that the preview handed to Obsidian, how far a playlist is, and which tabs "Save many links …" opened. |
| Access to all websites (optional host permission, not in the Firefox package) | For "Save many links …": the links of the user can lead to any website, and nobody clicks the button on each page. The browser asks when the user starts an import. knips gives the access back when the import ends, unless the option for pictures needs it. Also for the option "Save pictures too", which is off at first: the pictures of a page can come from any server, and many of these servers do not let other websites read them. The browser asks when the user ticks the box, and knips gives the access back when the user unticks it. |

The installation asks for no host permissions; the one above is optional. The store packages do not ask for
`nativeMessaging`. All code is in the package; knips loads no code from the network.

The content security policy allows `wasm-unsafe-eval`, because `reader.wasm` in the package reads the pages and fills the template. It is
WebAssembly (a compiled program that the browser runs), has no access to network or files, and only gets the page, the
template, the time and the time zone.

## Data usage answers (Chrome)

- Collected or processed: **web history** (the address of the pages you save) and **website content** (their
  content). It goes to Obsidian on your computer, or into a folder the user chose, or if the user asks for it to the clipboard or the downloads. On some websites the request for more content goes to
  that website, and for some posts on X to `api.fxtwitter.com` or `publish.twitter.com`, and with the option "Save pictures too" the pictures of a note are loaded from the servers the page names, without cookies, see
  [PRIVACY.md](../PRIVACY.md).
- None of: personally identifiable information, health, financial, authentication, personal communications,
  location, user activity. A page you save can contain any of these; knips does not look for them.
- Certify: no selling to third parties, no use unrelated to the single purpose, no use for creditworthiness.
- Privacy policy: https://github.com/Project-Sanguine/knips/blob/main/PRIVACY.md

Firefox: required data collection permissions `browsingActivity` and `websiteContent`.

## Instructions for reviewers

1. Install Obsidian from https://obsidian.md and create a vault.
2. Install the extension. In Chrome a page asks where knips should save your notes: click "Use Obsidian".
3. Open any article and click the red drop. If it is not next to the address bar, click the puzzle icon there first. A window
   shows the note. Click "Save".
4. Allow the browser to open Obsidian. The note is in the folder Clippings.
5. Optional: open the settings of the extension. In Chrome right-click the red drop and choose "Options". In Firefox
   right-click it, choose "Manage Extension", then "Preferences" ("Options" on Windows) in the menu with the three dots. Change
   "Folder in the vault" and click "Save". Click the red drop on another article, then "Save". The note is in that folder.
6. Optional, Chrome: under "Save notes" in the settings choose "In a folder", click "Choose a folder", then "Allow", and
   answer "Allow on every visit". Click the red drop on an article, then "Save". The window says which note is in which folder.
7. Optional, Chrome: right-click the red drop, choose "Save many links …", paste two links, click "Find links", choose a
   folder and click "Start". The browser asks for access to all websites. After the import the extension does not have it any more.
8. Optional: right-click the red drop and untick "Preview before saving". A click then saves without the window.

## Graphics

| Graphic | Size | State |
|---|---|---|
| Icon in the package | 128x128 PNG (art 96x96, 16 px transparent edge) | `extension/icon128.png`; the drawing is 118x102, larger than the 96x96 Chrome suggests |
| Screenshot, at least 1, up to 5 | 1280x800 or 640x400, square corners | All five in `docs/images/store/chrome`, in the order of their numbers |
| Small promo tile (optional) | 440x280 | `docs/images/store/tile.png` |
| Marquee (optional) | 1400x560 | `docs/images/store/marquee.png` |
| Firefox screenshots | 1280x800 recommended | All five in `docs/images/store/firefox`, in the order of their numbers. They show only what the package for Firefox can do |

knips and Obsidian in them are real. The websites and folders are made up, and the window of the browser is drawn.
`node tools/pictures.mjs stores FOLDER` makes them again with the packages in `FOLDER/chrome` and `FOLDER/firefox`.

The descriptions of the pictures for Firefox:

1. A guide to repotting a fern appears beside the Obsidian note, with the steps intact and the sidebar gone.
2. The preview lets you edit the file name, note and destination before clicking Save.
3. An Obsidian search for “press it down” finds the phrase at 0:41 in the saved YouTube transcript.
4. The paragraph highlighted on the web page appears in a new note with a link to the original article.
5. The settings on the left give the note on the right a dated file name and the tags “garden” and “spring”.

## Submitting from GitHub

`.github/workflows/stores.yml` does it when somebody starts it, never by itself:

| Command | What it does |
|---|---|
| `gh workflow run stores.yml -f action=status` | Says which version is public and which one waits. Changes nothing. |
| `gh workflow run stores.yml -f action=submit -f tag=v1.10.0` | Sends the packages of this published release to both stores, for Firefox with the source. `-f store=chrome` or `-f store=firefox` for one. |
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
