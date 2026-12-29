# knips

A button in the browser. One click saves the current page as a Markdown note in your Obsidian vault.

![A click on the icon saves an article about ferns. The badge says OK, and the note with its text is in the folder.](docs/images/demo.webp)

This is the version with the program for Linux. The window and the pointer are drawn and the article is made up. The
badge, its time and the note are what knips really did.

<picture>
<source media="(prefers-color-scheme: dark)" srcset="docs/images/popup-dark.png">
<img src="docs/images/popup-light.png" width="484" alt="The preview with the name and the text of a note, and a button to save it.">
</picture>

With the [preview](#preview) on, you can change the name and the text first.

Install the extension and you are done: a click hands the note to Obsidian, which saves it in the folder
`Clippings` of the vault you used last. The browser asks whether it may open Obsidian; tick "Always allow"
there. In the [options](#options-of-the-extension-alone) you can choose the vault, the folder and the tags.

On Linux a small extra program can write the files instead. Then Obsidian does not have to be there, and knips
can also undo, find pages you already saved, save YouTube playlists and use your own templates.

| | extension alone | with the program for Linux |
|---|---|---|
| Install | one click in the store (not published yet) | [a package and a script](#with-the-program-for-linux) |
| Who writes the note | Obsidian, which opens | the program, in any folder |
| Preview, selected text, transcript of a YouTube video | yes | yes |
| [Save many links](#save-many-links) at once | in Chrome and Edge | yes |
| After a click: undo and "already saved" | no | yes |
| Playlists, templates, rules per website | no | yes |
| Speed | fast | about the same, faster on very long pages |

Until knips is in the store, the extension alone is installed by hand:

1. Download `knips-chrome-VERSION.zip` from the releases of this repository and unpack it into a folder you keep.
2. Open `chrome://extensions` (Brave has `brave://extensions`, other browsers their own page).
3. Turn on **Developer mode**, click **Load unpacked** and choose that folder.

The Firefox package next to it is not signed yet, so a normal Firefox does not keep it.

## Supported browsers

Chromium, Google Chrome, Brave, Vivaldi, Microsoft Edge and Opera. The program needs x86-64 Linux with glibc
2.34 or newer.

- knips is developed and tested in Chromium. The package for Linux was also installed once on a fresh Ubuntu 24.04 with Chrome.
- Firefox: tests with Firefox 162 worked, with the button, the preview and 119 saved pages one after another. Firefox only
  keeps extensions that Mozilla has signed, and that has not happened yet.
- Handing notes to Obsidian was tested on Linux with Obsidian 1.16.2, not yet on Windows and macOS.
- "Save many links" was tested in Chromium with 400 links to made-up websites, which took about four and a half
  minutes, and once with 25 links to real ones.
- Browsers installed as Flatpak or Snap cannot start the program.

## With the program for Linux

The program is written in [Blood](https://github.com/anomalyco/blood), a programming language that is still
early pre-alpha.

1. Download `knips-linux-x86_64.tar.gz` from the releases of this repository.
2. Unpack it and run `./install.sh` in the unpacked folder. Your browser must have been started once before.
   The installer copies the host program and the extension to `~/.local/share/knips`; you can delete the
   unpacked folder afterwards.
3. Open `chrome://extensions` (Brave has `brave://extensions`, other browsers their own page).
4. Turn on **Developer mode**, click **Load unpacked** and choose the folder that `install.sh` printed.
5. A setup page opens and asks for the folder your notes go to.
6. If you like, pin knips next to the address bar.

No compiler is needed for a release.

## Update and remove

To update, download the new release, unpack it, run `./install.sh` again and click the reload button of knips
on `chrome://extensions`. If the extension and the host program do not fit together, knips says so.

To remove, run `./install.sh --remove` and remove the extension on `chrome://extensions`. If you deleted the
unpacked folder, download and unpack the release again for that. Your notes and settings stay.

## Use

This describes knips with the program. Without it the badge only shows **OK** when the note was handed to
Obsidian, or a red **!**.

Click the red drop or press `Alt+Shift+K`. The badge on the icon tells what happened, and pointing at the
icon tells more.

| Badge | Meaning | Clicking again while it shows (5 seconds) |
|---|---|---|
| **OK** | The note is saved. | Undo: the note goes to the trash of the desktop. |
| **=** | There already is a note of this page, nothing was saved. | Saves another copy. |
| **↶** | The note was taken back. | Saves the page again. |
| **…** | knips is still working, or waits until the page has loaded. | |
| red **!** | Not saved. The tooltip gives the reason. | Tries again. |
| red **OK** | Saved, but the host program failed on the way, or videos of a playlist are missing. | Undo. |
| a number | So many videos of a playlist are done. | |

- A second click within 0.6 seconds counts as a double click and does nothing.
- If text is selected, only that text is saved. This does not count for text in input fields and in embedded
  frames (iframes); there knips saves the whole page.
- If the name is taken, the new note is called "Title 1", "Title 2" and so on. knips never overwrites a note.
- The tooltip also says how the note was made: the **fast way** (the host program reads the page) or the
  **slow way** (the library [Defuddle](https://github.com/kepano/defuddle) reads it in the browser), with the
  reason. [docs/DESIGN.md](docs/DESIGN.md) explains the two ways.

**Already saved** means that a note in one of the folders from the settings, or in a folder below, has the
address of the page in its properties. knips ignores differences that do not matter, such as `www.`, `utm_…`
or `twitter.com` instead of `x.com`. It does not look elsewhere in the vault, and it does not look when you
save selected text.

### Preview

Right-click the icon and tick **Preview and open in Obsidian**. A click then first shows the name and the
text of the note, and you can change both. **Save** (or `Ctrl+Enter`) writes the file and opens it in
Obsidian. The first time, the browser asks whether it may open Obsidian. Click outside the window and it
closes without saving.

### Playlists on YouTube

Open the page of a playlist (`youtube.com/playlist?list=…`) and click the icon. Each video with a
transcript becomes a note of its own, in a folder named after the playlist inside your usual folder. The icon
counts along. Keep the tab open until it says **OK**.

- Videos you already have a note of are skipped, so a later click only gets what is new or was missing.
- Videos without a transcript get no note, the tooltip names them. This includes videos with an age limit if
  you are not signed in.
- For 25 seconds after the **OK**, a click moves all notes of this run to the trash.
- YouTube blocks who asks too much. In one test that happened after about 250 videos in 80 seconds, and knips
  now asks more slowly. A list of 158 videos then went through in 85 seconds, but YouTube sent no more video pages a few
  minutes later. Where the limit is, is not known. If YouTube blocks, knips stops and says so, and
  YouTube may ask you for a captcha for a while.
- There is no preview for playlists. A video opened from a playlist is saved alone, like any page.

### Save many links

Right-click the icon and choose **Save many links …**. A page opens that takes the bookmarks you exported from
your browser, a text or Markdown file with links, or pasted text. It shows how many pages it found, in which
folders, and what it leaves out, such as files and addresses in your own network. Untick what you do not want
and click **Start** ([picture](docs/images/import.png)).

- The browser then asks for access to all websites, because the links can lead anywhere. knips gives the access
  back at the end.
- knips opens the pages in background tabs, up to three at a time and one of each website, and closes them again.
  They open with your sign-ins, as if you visited them. Keep the page of knips open until it is done.
- The folders of the bookmarks become folders below your usual one, unless you untick that.
- Pages you already have a note of are skipped. A link that leads on to another address is loaded once more to see that.
- After three failures in a row knips leaves a website alone.
- At the end you see what was not saved and why ([picture](docs/images/import-result.png)). You can try those
  again, take everything back, or save a report.

Without the program you first choose a folder of your vault, and knips writes the notes there itself. This needs
Chrome or Edge, does not work in Firefox, and undo deletes the notes instead of moving them to the trash.

## Options of the extension alone

Right-click the icon and open the options. There you choose the vault, the folder and the tags of new notes.
Without a vault the notes go to the one you used last, without a folder to the top of the vault. A link
opens the vault, so you can see whether its name is right. "Save many links" takes only the tags from here.

## Settings and templates

This is about the version with the program.

The setup page sets the folder. Everything else is in the text file `~/.config/knips/config`: other folders,
names, tags and templates, also per website. [docs/SETTINGS.md](docs/SETTINGS.md) explains it.

## Limits

- No highlights, no reader mode, no AI features.
- Pictures are not downloaded, the note links to them.
- No PDFs and no internal pages of the browser.
- No notes above 64 MB, which only happens with huge embedded pictures.
- A page that takes the host program longer than 20 seconds to read is not read the fast way.
- Only what the page has loaded is saved, for example not the replies further down on X.
- Very long pages that go the slow way can block the tab for many seconds.
- File systems without hard links (such as exFAT) work through a fallback.
- If you allow knips in incognito windows, pages there are saved like all others.

## Privacy

knips has no server and collects nothing. It reads a page only after your click. With "Save many links" the
click on **Start** counts for all pages of the list. The note goes to your disk or to Obsidian on your
computer. On some websites the library that reads the page asks that website for more, for example the
transcript of a YouTube video. In one case another service is asked: if a post on X cannot be read from the
page, its address goes to `api.fxtwitter.com` or `publish.twitter.com`. [PRIVACY.md](PRIVACY.md) lists every
case.

## Build from source

You need Node 24.2 or newer, Blood 0.0.26, clang 16 or newer and, for the tests, Chromium.
[CONTRIBUTING.md](CONTRIBUTING.md) has the steps.

## Licence

MIT, see [LICENSE](LICENSE). The work of others that is in knips is listed in
[THIRD-PARTY.txt](THIRD-PARTY.txt). To report a security problem, see [SECURITY.md](SECURITY.md).
