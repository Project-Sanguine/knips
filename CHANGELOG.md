# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/). Versions before 1.5.0 were not committed;
their entries come from the development notes.

## [Unreleased] 1.9.0

### Added
- "Save many links …": saves the pages of exported bookmarks or of a list of links, with their folders, a list of the
  saved pages, a report and undo.
- Options for the version from a store: vault, folder and tags.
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
- Undo of a playlist also removes its folder if that is empty.
- Temporary files that a power cut left behind are removed after a day.
- Time limits, so that a page cannot keep knips busy.
- Text from a page no longer runs as a Templater command or a `dataviewjs` block.
- On file systems without hard links notes are saved through a fallback.

### Fixed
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

First committed version: one click saves a page as a note.

## [1.4.0]

### Added
- The host program reads pages of X, Reddit, Hacker News, GitHub, Bluesky, Mastodon, Discourse, Substack,
  Medium, LWN, Wikipedia and LeetCode.

## [1.3.0]

### Added
- The host program handles footnotes, formulas, code blocks and callouts.
