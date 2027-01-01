<p align="center">
  <img src="extension/art/cut.png" width="144" alt="Dr. Knips, a tiny blood drop in a lab coat, cutting an article out of a web page">
</p>

<h1 align="center">knips.</h1>
<p align="center"><strong>Web Clipper for Obsidian</strong></p>

Clip a page, a selection or a YouTube transcript straight into your Obsidian vault.
Click the red drop or press <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>K</kbd>. A window shows the note: **Save** keeps it. You can [turn the window off](#preview) and save with one click.

<p align="center">
  <a href="#get-started">Get started</a> ·
  <a href="#speed">Benchmarks</a> ·
  <a href="#save-many-links">Import bookmarks</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="CONTRIBUTING.md">Build from source</a>
</p>

![With the preview off, a click saves “Repotting a fern” as a Markdown note. The badge turns to OK and the file appears in the vault.](docs/images/demo.webp)

*Linux host demo. The browser and cursor are illustrated. The timing, badge and saved note come from a real run.*

knips can only read the page you click on. Only "Save many links" needs access to all websites, and the browser
asks you first.

If you want to highlight text or use Safari, the Obsidian Web Clipper is the better choice.

## What knips saves

- Articles, with their text, headings, links and code. The [preview](#preview) lets you edit the note first.
- Selected text, without the rest of the page.
- The transcript of a YouTube video, when one is available. A [playlist](#playlists-on-youtube) becomes one note per video.
- The pages of [an exported bookmarks file](#save-many-links) or a pasted list of links. You can keep the folder structure.

Playlists and bookmarks need Chrome, Edge or the Linux host.

<a id="how-fast"></a>

## Speed

A news article of 50 KB takes 24 ms from the shortcut to the Markdown file if knips [saves in a folder](#save-in-a-folder), and 471 ms through Obsidian.

| Page | knips, saves directly | knips → Obsidian | Obsidian Web Clipper → Obsidian | knips with the Linux host |
|---|---:|---:|---:|---:|
| Blog post · 2 KB | 27 ms | 408 ms | 1,004 ms | 27 ms |
| News article · 50 KB | 24 ms | 471 ms | 1,060 ms | 31 ms |
| Guardian article · 375 KB | 35 ms | 439 ms | 1,083 ms | 41 ms |
| GitHub README · 690 KB | 76 ms | 517 ms | 1,340 ms | 77 ms |
| Encyclopedia article · 560 KB | 112 ms | 532 ms | 2,404 ms | 94 ms |
| Wikipedia · 2 MB | 218 ms | 647 ms | 2,699 ms | 204 ms |

knips follows the same extraction rules as the Obsidian Web Clipper and corrects some of their mistakes.
In a separate 30-page quality test, knips kept every checked passage on 29 pages, Obsidian Web Clipper on 28.

<details>
<summary>How we measured it</summary>

We tested knips and Obsidian Web Clipper 1.8.6 on December 31, 2026, shortly before knips 1.9.1.
Each number is the median of 30 runs after five warm-ups in Chromium 159 on one Linux machine (Intel i7-7700, 32 GB RAM, btrfs).
Pages were served locally. Scripts on saved websites were disabled.

We timed each run from the shortcut or button command until the file appeared. knips saved with one click, without the [preview](#preview). Obsidian was already running with an empty vault.
For Web Clipper we automated the second click as soon as its window was ready. The table excludes human reaction time and does not measure Quick Clip.
The two Obsidian columns use the same destination. Saving in a folder and the Linux host write the file themselves and skip the handoff to Obsidian.
The fair comparison for them is Web Clipper saving to a file: 605 ms on the blog post, 681 ms on the news article and 2,282 ms on Wikipedia.

The quality test used 16 saved pages and 14 purpose-built examples. Two came from the knips test suite, which may favour both clippers because they share extraction rules.
knips was corrected with the help of these pages. [docs/BENCHMARKS.md](docs/BENCHMARKS.md) has all numbers, also for other extensions.

</details>

## Get started

If you have Obsidian, start with the extension. It sends notes to `Clippings` in your last used vault.
The first time you clip, your browser asks to open Obsidian. You can [change the vault, the folder and what a note looks like](#settings-of-the-extension-alone).

In Chrome and Edge knips can also [save in a folder](#save-in-a-folder), without opening Obsidian.

The optional [Linux host](#with-the-program-for-linux) writes Markdown to a folder of your choice, even without Obsidian.
It also adds duplicate detection and per-site rules, and undo moves notes to the trash.

### Install the extension

Get knips from the [Chrome Web Store](https://chromewebstore.google.com/detail/knips/jenlopgddhdcofiohndmjpmbjogjpnpn). The version for Firefox is waiting for Mozilla's review.

Without the store, use the Chromium package from [Releases](https://github.com/Project-Sanguine/knips/releases) or [build from source](CONTRIBUTING.md).

1. Unpack `knips-chrome-VERSION.zip` into a folder you want to keep.
2. Open `chrome://extensions` (or `brave://extensions` in Brave).
3. Turn on **Developer mode**, click **Load unpacked** and choose that folder.

Firefox requires a signed extension for a permanent installation.

### Supported browsers

Chromium, Google Chrome, Brave, Vivaldi, Microsoft Edge and Opera. The optional host needs x86-64 Linux with glibc
2.34 or newer.

- knips is developed and tested in Chromium. The package for Linux was also installed once on a fresh Ubuntu 24.04 with Chrome.
  With the Linux host, Brave, Vivaldi, Edge and Opera are not tested yet.
- Firefox: tests with Firefox 162 worked, with the button, the preview and 119 saved pages one after another. Firefox only
  keeps extensions that Mozilla has signed, and that has not happened yet. The Linux host does not work with Firefox yet.
- Handing notes to Obsidian was tested on Linux with Obsidian 1.16.2, on Windows 11 in Chrome 159 and on macOS 26 in Chrome 159 with Obsidian 1.15.1. Saving directly was tested on Linux and Windows 11, on macOS only by automatic tests without a real folder.
- "Save many links" was tested in Chromium with 400 links to made-up websites, which took about four and a half
  minutes, and once with 25 links to real ones.
- Browsers installed as Flatpak or Snap cannot start the program.

## With the program for Linux

The Linux host starts when the extension needs it. You only need the release package to run it.

1. Download `knips-linux-x86_64.tar.gz` from [Releases](https://github.com/Project-Sanguine/knips/releases) when available.
2. Unpack it and run `./install.sh` in the unpacked folder. Your browser must have been started once before.
   The installer copies the host program and the extension to `~/.local/share/knips`; you can delete the
   unpacked folder afterwards.
3. Open `chrome://extensions` (Brave has `brave://extensions`, other browsers their own page).
4. Turn on **Developer mode**, click **Load unpacked** and choose the folder that `install.sh` printed.
5. A setup page opens and asks for the folder your notes go to.
6. If you like, pin knips next to the address bar.

No compiler is needed for a release.

### Update and remove the Linux host

To update, download the new release, unpack it, run `./install.sh` again and click the reload button of knips
on `chrome://extensions`. If the extension and the host program do not fit together, knips says so.

To remove, run `./install.sh --remove` and remove the extension on `chrome://extensions`. If you deleted the
unpacked folder, download and unpack the release again for that. Your notes and settings stay.

## Use

With the extension alone, **→** means knips sent the note to Obsidian. The browser does not tell knips whether Obsidian
opened. If you cancelled its question, there is no note: click again and allow it. The preview keeps your changes for that.
A red **!** means something went wrong.
If it [saves in a folder](#save-in-a-folder), it uses the badges below.

Click the red drop or press `Alt+Shift+K`. The [preview](#preview) opens, and **Save** saves the note. If you turned the preview
off, the click saves at once: the badge on the icon tells what happened, and pointing at the
icon tells more.

| Badge | Meaning | Clicking again while it shows (5 seconds) |
|---|---|---|
| **OK** | The note is saved. | Says that the note is there already. One more click saves another copy. |
| **=** | There already is a note of this page, nothing was saved. | Saves another copy. |
| **↶** | The note was taken back. | Saves the page again. |
| **…** | knips is still working, or waits until the page has loaded. | |
| red **!** | Not saved. The tooltip gives the reason. | Tries again. |
| red **OK** | Saved, but the host program failed on the way, or videos of a playlist are missing. | For a page as with **OK**. For a playlist it gets what is missing. |
| a number | So many videos of a playlist are done. | |

- A second click within 0.6 seconds counts as a double click and does nothing.
- If text is selected, only that text is saved. This does not count for text in input fields and in embedded
  frames (iframes); there knips saves the whole page.
- If the name is taken, the new note is called "Title 1", "Title 2" and so on. knips never overwrites a note.
- If the host program could not read a page, the library [Defuddle](https://github.com/kepano/defuddle) reads it in the
  browser. The tooltip then says **slow way** with the reason. [docs/DESIGN.md](docs/DESIGN.md) explains the two ways.

### Undo

Right-click the icon and choose **Undo**. The entry names the last note, or how many notes a playlist made, and stays until
the next note or until you close the browser. The Linux host moves the notes to the trash of the desktop. Without it they are
deleted for good, but only if nobody changed them since. Notes that went to Obsidian have no undo here; delete them there.

**Already saved** means that a note in one of the folders from the settings, or in a folder below, has the
address of the page in its properties. knips ignores differences that do not matter, such as `www.`, `utm_…`
or `twitter.com` instead of `x.com`. It does not look elsewhere in the vault, and it does not look when you
save selected text.

### Preview

A click first shows the name and the text of the note, and you can change both. **Save** (or `Ctrl+Enter`) saves the note and opens
it in Obsidian. If knips [saves in a folder](#save-in-a-folder), the window says where the note is and closes after three seconds.
The first time, the browser asks whether it may open Obsidian. Click outside the window and it closes without saving.

To save with one click and without this window, right-click the icon and untick **Preview before saving**, or untick it in the
settings.

<picture>
<source media="(prefers-color-scheme: dark)" srcset="docs/images/popup-dark.png">
<img src="docs/images/popup-light.png" width="484" alt="The preview with the name and the text of a note, and a button to save it.">
</picture>

Below the text you can enter another folder for this one note. It is inside your usual one, or with Obsidian in the vault. The arrow next to **Save** has more ways:

- **Copy to clipboard** copies the text, and **Download as file** gives it to your browser as a Markdown file. Neither saves a note.
- **Open in Obsidian** sends this one note to Obsidian. It is only there if knips [saves in a folder](#save-in-a-folder).

### Copy or download

Right-click the icon or the page, but not a link or a picture, and choose **Copy to clipboard** or **Download as file**. You get the same text that a
click would save, with its properties, and nothing is saved in your vault. If text is selected, it is only that text. In
the menu of the page both are under **knips**. The badge says **OK** here too, but there is nothing to undo.

Text selected in an input field or an embedded frame cannot be copied this way, and some websites allow no downloads;
knips says so. On a page without https the browser may ask first.

### Playlists on YouTube

*Requires Chrome or Edge, or the Linux host. Does not work in Firefox.*

Open the page of a playlist (`youtube.com/playlist?list=…`) and click the icon. Each video with a
transcript becomes a note of its own, in a folder named after the playlist inside your usual folder. The icon
counts along. Keep the tab open until it says **OK**.

- Videos you already have a note of are skipped, so a later click only gets what is new or was missing.
- Videos without a transcript get no note, the tooltip names them. This includes private videos, those with an age limit and
  those for members of a channel.
- [Undo](#undo) takes all notes of the last run back.
- Without the Linux host, knips writes the notes into [your folder](#save-in-a-folder). If you use Obsidian for your
  notes instead, the click opens the page of [Save many links](#save-many-links) with the playlist in it, and you choose a folder there.
- YouTube blocks who asks too much. In one test a list of 686 videos stopped after 607, and a second click more than an
  hour later got the rest. In another, YouTube sent no more video pages a few minutes after a list of 158 videos.
  Where the limit is, is not known. If YouTube blocks, knips stops and says so, and
  YouTube may ask you for a captcha for a while.
- There is no preview for playlists. A video opened from a playlist is saved alone, like any page.

### Save many links

Right-click the icon and choose **Save many links …**, or open it in the settings. A page opens that takes the bookmarks you exported from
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
  again, take everything back after a question, or save a report.

Without the program you first choose a folder of your vault, and knips writes the notes there itself. This needs
Chrome or Edge, does not work in Firefox, and undo deletes the notes instead of moving them to the trash.

## Settings of the extension alone

Right-click the icon and choose **Options**. There you choose the vault, the folder, the names, the tags and the template of new notes.
Without a vault the notes go to the one you used last, without a folder to the root of the vault. A link
opens the vault, so you can see whether its name is right. "Save many links" takes the names, tags and template from here,
but not the vault and the folder.

A template says which properties a note has and how its text is laid out. An example below it shows the result while you
type, and a button restores the default template. [docs/SETTINGS.md](docs/SETTINGS.md#templates) lists everything that can stand in it.

### Save in a folder

In Chrome and Edge the settings also let you choose how knips saves notes:

- **In a folder**: knips writes the note into a folder you choose. Obsidian can stay closed.
- **In Obsidian**: Obsidian opens and saves the note. knips needs no access to a folder. Each save creates a new note in Obsidian, and knips cannot undo that.

Until 1.9.2 these were called “Save directly” and “Open in Obsidian”. knips asks after the installation which of the two you want. If you close that page without an answer, the first click
opens it again.

You choose the folder once. The browser asks whether knips may edit files there, and then a second
time. Choose **Allow on every visit** the second time, or the access ends when you close the settings. The browser does
not accept some folders, such as the home folder or Documents itself; a folder inside Documents is fine.

knips never overwrites a file there. If the name is taken, the new note is called "Title 1". If the access or the folder
is gone, knips says so and opens the settings, and the note is not saved. The preview has a button for that.

Firefox does not let extensions write into a folder. Brave does so only after you switch on
`brave://flags/#file-system-access-api`.

## Settings and templates

With the Linux host, the setup page sets the folder, the names, the tags and the template. Rules for single websites are in the text file
`~/.config/knips/config`. [docs/SETTINGS.md](docs/SETTINGS.md) explains it.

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

## Written in Blood

The same [Blood](https://github.com/anomalyco/blood) reader runs as WebAssembly inside the extension and as native code in the Linux host.
It follows [Defuddle](https://github.com/kepano/defuddle)'s extraction rules. For selections and sites that need special handling, including YouTube, knips uses Defuddle in the browser.
[How the two readers work](docs/DESIGN.md)

Blood is still in early pre-alpha. Keep a backup of your vault.

## Build from source

You need Node 24.5 or newer, Blood 0.0.30, clang 16 or newer, `wasm-ld` (part of LLVM) and, for the tests, Chromium.
[CONTRIBUTING.md](CONTRIBUTING.md) has the steps.

## Licence

MIT, see [LICENSE](LICENSE). The work of others that is in knips is listed in
[THIRD-PARTY.txt](THIRD-PARTY.txt). To report a security problem, see [SECURITY.md](SECURITY.md).

---

<p align="center">
  <img src="extension/art/sleep.png" width="96" alt="Dr. Knips asleep on a pile of books"><br>
  <a href="https://github.com/Project-Sanguine">PROJECT SANGUINE</a>
</p>
