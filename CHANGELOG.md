# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/). The public history starts with 1.9.1;
the entries before it come from the earlier development. An early 1.9.0 went to the Chrome Web Store on 2026-12-29.

## [1.10.0] - 2027-01-02

### Added
- Rules for websites in the settings of the store version: notes from these websites go to a folder of their own and get extra tags.
  The preview shows that folder. With the program for Linux such rules were already in its settings file.
- "Add to daily note" in the menu of the icon and of the page, and behind the arrow next to **Save**: adds the page or the selected text
  to the end of the daily note in Obsidian, with a link to the page. A second entry does the same with a note that you name in the
  settings of the store version.
- "Save pictures too" in the settings of the store version, off at first and only for notes in a folder: the pictures of a page go into a
  folder "attachments" next to the note. Some websites do not let other pages show their pictures, and in Obsidian these were missing.
  The browser asks for access to all websites when you turn this on, and knips gives it back when you turn it off.

### Changed
- The preview is faster, above all on long pages. On a long encyclopedia article **Save** can be used after about half the time, and the
  whole note is there a fifth sooner. A long note shows its start first.
- After an installation or an update knips reads a made-up article in the background. The browser then keeps the optimised code of the
  reader, without which the first notes took longer.
- The reader is up to a quarter faster on long pages. The notes are the same.
- Saving from the preview shows "…" on the icon until the note is saved.
- "Save many links …" is the last entry in the menu of the icon. The browser shows six there, so it is missing while there is a note to undo
  and one to add to. It is also in the settings.

### Security
- A page could put its own text in place of the note when the preview handed it to Obsidian through the clipboard, which it does for every note on
  Windows and Mac and for long ones on Linux. With Templater set to run on new files, commands in that text could have run. The preview now copies the
  note itself, and the page does not notice. [SECURITY.md](SECURITY.md) says what is left without the preview.
- "Save many links" looks at the address of a page once more before it saves it. A page that went on to an address in your own network after some
  seconds was saved.

### Fixed
- If a note cannot be saved in the folder, the preview still has what you changed when you open it again.
- After saving from the preview knips names the subfolder too.
- A click on the next page within half a second after a note was saved did nothing. It saves that page now.
- With "Save pictures too" switched on, a click on the source of a page (`view-source:`) gets an answer.
- With the program for Linux, notes are also found again if the template has the address in single quotation marks.
- Some texts of the settings and of the setup page, which spoke of saving with one click or of a folder where there is none.
- Whoever goes on to another page in the same tab while a note is still being saved can click there too: that page comes next. And it no longer
  shows "OK" for the page before.
- docs/BENCHMARKS.md compared knips without a window with the window of the Obsidian Web Clipper, and that window opened a quarter of a second late
  because its icon was not pinned. Both are measured again in the same way. Its shortcut "Quick clip" works on four of the six
  pages if the icon is pinned, where the page had only reported empty notes.

## [1.9.5] - 2027-01-02

Not published. Its changes came out with 1.10.0.

### Changed
- The short description in the stores names the preview, and the one of the package for Linux no longer promises one click.

### Fixed
- The installer for Linux also works for Opera without Chrome. Opera looks for the program only in the folder of Chrome.

## [1.9.4] - 2027-01-01

### Changed
- A click now opens the preview, and **Save** saves the note. To save with one click as before, untick "Preview before saving" in
  the menu of the icon or in the settings. Whoever had switched the preview on or off keeps that.
- After saving in a folder the preview says which note is in which folder, and closes after three seconds.

## [1.9.3] - 2027-01-01

### Changed
- A second click no longer takes a note back. It says that the note is already saved, and one more click saves another
  copy. Undo is now an entry in the menu of the icon. It names the note and works until the next save or the end of the browser.
  Notes that were edited since are kept.
- "Save many links" asks before it takes the notes of an import back.
- Right after the installation there are two buttons, "Choose a folder" and "Use Obsidian". The first one opens the dialog for the
  folder at once. Firefox now also shows how to start.
- The settings show the preview and "Save many links", which were only in the menu of the icon. "Save directly" and
  "Open in Obsidian" are now called "In a folder" and "In Obsidian".
- The entry for the preview is always called "Preview before saving".
- Plainer texts in the settings and in the preview. Messages about faults say what to do next, without the words of the browser.

### Added
- After the first note in a folder a small window once shows where it is.

## [1.9.2] - 2027-01-01

### Fixed
- "Save directly" without a folder no longer hands the notes to Obsidian without a word. knips now asks for the folder.
- If the browser refuses the access to a page right after the click, knips tries once more by itself.
- If the preview is closed before a note is written and the browser cannot write it, the icon now says so.
- Two pages of knips that save notes with the same title at the same moment no longer overwrite each other.

### Changed
- Store version in Chrome and Edge: if nobody has chosen yet between "Save directly" and "Open in Obsidian", the first click asks again.
- Built with Blood 0.0.30.
- Plainer texts in the preview and on the setup page.
- The options say when a note for Obsidian replaces what you copied before.

## [1.9.1] - 2026-12-31

### Added
- Your own template and your own pattern for the names of notes in the version from a store, with the same places and
  filters as with the program, and an example that shows the result while you type.
- In the stores the name is "knips: Web Clipper for Obsidian".
- Name, tags and template on the setup page of the version with the program. Rules for single websites and comments in the
  settings file stay as they are.
- "Save many links …": saves the pages of exported bookmarks or of a list of links, with their folders, a list of the
  saved pages, a report and undo.
- Options for the version from a store: vault, folder and tags.
- "Save directly" for the version from a store in Chrome and Edge: the browser writes the note into a folder you choose,
  without Obsidian, and a second click takes it back.
- After the installation from a store, Chrome and Edge ask once whether knips saves directly or with Obsidian.
- YouTube playlists also in the version from a store, in Chrome and Edge: one note per video, in a folder you choose.
- Long YouTube playlists get further before YouTube blocks: 607 videos in a row in a test, before that 179. knips no
  longer loads the whole page of each video.
- "Save many links" gives a page without text three more seconds, because some load it after their menu.
- Pasted addresses that end with `_` stay whole, as those of some videos and playlists do.
- "Copy to clipboard" and "Download as file" in the menu of a right click on the page or the icon.
- In the preview: another folder for this note, and a menu to copy it, download it or open it in Obsidian.
- With Obsidian the badge now says → instead of OK, because the browser does not tell whether Obsidian opened. If you
  cancel its question, the preview still has your changes.
- Dr. Knips in the popup and on the pages of knips.
- Pictures and a demo in the README.
- A version for the stores that needs nothing but Obsidian. It reads pages with the code of the host program, compiled
  to WebAssembly.
- New icons with Dr. Knips.
- Release packages that need no compiler. The installer registers the browsers that are there.
- A setup page that asks for the folder.
- Light mode.
- The extension notices if the host program is too old.
- More supported browsers.

### Changed
- An empty `tags =` at the top of the settings file now means no tags. Before, it meant `clippings`.
- Reading a long page takes about a fifth to a half less time, and in Chromium the first click after a pause is faster too.
- In a folder with 20,000 notes the program finds out in about a third of the time that a page is new.
- Undo of a playlist also removes its folder if that is empty.
- A video of a playlist that YouTube did not send gets a second try at the end.
- Temporary files that a power cut left behind are removed after a day.
- Time limits, so that a page cannot keep knips busy.
- Text from a page no longer runs as a Templater command or a `dataviewjs` block.
- A template with a place like `{{title}}` inside a Templater command `<% … %>` is refused if Templater runs in new notes:
  a page could have added commands of its own there. `{{date}}`, `{{time}}`, `{{words}}` and `{{tags}}` still work there.
- On file systems without hard links notes are saved through a fallback.

### Fixed
- Code keeps the blanks before its first line, and `[](…)` and `!![]` in code within a line stay as they are.
- `%%` in the text of a page no longer hides what follows in Obsidian.
- Code for the plugin Dataview is also broken up in tables of HTML, in titles and in all other fields.
- Lists in the properties of a template stay valid if text stands beside a place, like `["{{title}} ({{site}})"]`. Empty
  entries are left out.
- A playlist that YouTube breaks off keeps the videos known by then.
- Notes of addresses that end with `'` are found again, and the list of saved links also leads to names with `#`, `?` or `&`.
- "See also" and "Further reading" stay in the note, with everything after them.
- Joined emoji like 👩‍👩‍👧‍👦 stay one sign, and so do joined letters in the scripts of India.
- Code on GitHub and in the documentation of Python and React keeps the name of its language.
- A link to another part of the same page has the full address, so it works in the note.
- A title with a dash is only cut if what follows is the name of the website.
- A picture and its caption stay if the caption links to a social network.
- A page that writes about `<!--` or `<?php` no longer hides the rest of the note.
- A line break in a heading leaves a blank between the words.
- Inline code that the plugin Dataview would run is broken.
- If you follow a link while knips works, the next page is not saved in place of the first.
- Undo works for names of the greatest length.
- Undo leaves an empty folder that was there before.
- Components on pages with very many names of their own no longer end the host program.
- "Save many links": only a real block by YouTube keeps the other YouTube links from being loaded, and a mistake in a
  template no longer stops the search for earlier notes.
- The time limit of the host program also counts while it looks for an earlier note.
- A note that cannot be saved leaves no new empty folder behind.
- "Save many links" stops at once if a template is broken, or if the folder is gone or the disk full in a playlist.
- A page too large for a message leaves no host program behind.
- Coloured examples of HTTP headers, for example on MDN, keep all lines.
- Formulas on Wikipedia keep their fractions, limits and exponents. Wikipedia now sends their source in another place.
- After reloading a page, a click saves again instead of undoing the note from before.
- Undo of a playlist goes on if one of its notes is missing.
- Leaving a page while it is being saved no longer blocks the tab.
- If YouTube refuses transcripts, a playlist stops and says so instead of reporting videos without transcript.
- Only the address property of a note decides whether a page is already saved.
- Templates with Windows line ends keep their properties intact.
- Date places on the second line of a property in a template work.
- Long blocks of coloured code are quick to save.
- A page made to keep knips busy no longer blocks it in Firefox and in the preview.
- A complete playlist with more than 100 videos no longer claims that YouTube did not send the whole list.
- The tooltip says why a video of a playlist was not loaded.
- Pages whose address has a `/` before a `#` are recognised as already saved.
- Commands for Templater are also broken if the folder for notes is a link into the vault.
- The setup page keeps blanks in the name of a folder, and settings that are a link stay one.

## [1.8.0] - 2026-12-29

### Added
- YouTube playlists: one note per video.

## [1.7.0] - 2026-12-29

### Added
- Templates, rules per website, a warning if a page is already saved, and undo.

## [1.6.0]

### Added
- X articles in the new article view arrive with title and author.
- Scripts that are left out of the page are marked, and a rule that needs one refuses the page.

## [1.5.0] - 2026-12-28

One click saves a page as a note.

## [1.4.0]

### Added
- The host program reads pages of X, Reddit, Hacker News, GitHub, Bluesky, Mastodon, Discourse, Substack,
  Medium, LWN, Wikipedia and LeetCode.

## [1.3.0]

### Added
- The host program handles footnotes, formulas, code blocks and callouts.
