# Roadmap

knips gets things out of the web and turns them into usable files.

Checked against the code on 2026-12-31 (version 1.9.1). "Done" means tested on Linux in Chromium unless something else is said.

Rules for all of it: everything stays on the computer, no account, no server, no background service, few dependencies, one click. Something is measured before it is made faster, and existing code is used again before new code is written.

## Before the first release

| Task | State | Depends on | Effort |
| --- | --- | --- | --- |
| Install without a compiler: package, installer, setup page | done | | |
| Version check between extension and host program | done | | |
| Hostile pages: time limit, memory, file names, Templater commands | done | | |
| Notes on disks without hard links | done, tested with a simulated disk | | |
| Privacy: ask other servers only on the sites that need it | done | | |
| Playlists: rate limits, interrupted runs, undo in parts | done with a made-up YouTube | | |
| Playlist test with the real YouTube | done with version 1.8.0: 16 of 16 videos in 6.5 s on 2026-12-29. The version for the stores: 607 of 686 videos in 207 s on 2026-12-31, then YouTube blocked | | |
| The same with 1.9.0 and 158 videos | done on 2026-12-29: 149 notes in 85 s, undo worked. Asked again on 2026-12-30: the 6 "without transcript" have none, and the 3 that were not loaded came at once, so knips now tries such videos a second time | | |
| Licences of everything in the packages | done | | |
| Tests and packages on GitHub | done: tests and packages ran on 2026-12-29 in 5 minutes; a release was never made | public repository | 1 h |
| Save without the host program, for the store | done, tested with Obsidian 1.16.2 on Linux | | |
| The same on Windows | done on 2026-12-30 with Windows 11: the tests of the store version in Chrome 159 and Edge 160, and by hand in Chrome with the real Obsidian and a real folder, also copying, downloading and a folder for one note. In Brave 159 too, but saving directly needs its switch. Firefox 161 with a stand-in for Obsidian: the button, long pages, the preview, the options, copying and downloading worked | | |
| The same on macOS | done on 2026-12-31 with macOS 26.7.3 on GitHub: the tests of the store version in Chrome 159, and the real Obsidian 1.15.1, also when it was closed. Saving directly only without a real folder | | |
| Install the package on a fresh system | done in a container with Ubuntu 24.04: install, setup page, save, undo, update and remove with Chrome 156. On 22.04 only the installer and the program were tried; 20.04 is too old, and the installer says so | | |

## Improvements

| Task | State | Depends on | Effort |
| --- | --- | --- | --- |
| Popup in light and dark, larger text, keyboard, contrast | done | | |
| Final icons with Dr. Knips | done | | |
| Dr. Knips in the popup, the pages of knips and the pictures | done | | |
| Pictures and a short demo for the README and the stores | done | | |
| Save many links: bookmarks or a list, with folders, stop, another try, undo, report and a list of the saved pages | done; a run with 25 links to 19 real websites saved 22 in 14.5 s, two were dead on purpose, one website refused | | |
| The same with a few hundred real bookmarks | open | | 1 h |
| Code blocks that show HTTP headers in colour keep all lines | done | | |
| Options of the store version: vault, folder, tags | done, tested with Obsidian 1.16.2 on Linux | | |
| Template and names of notes in the store version, and on the setup page of the version with the program | done | | |
| Store version reads pages with WebAssembly | done, see [docs/BENCHMARKS.md](docs/BENCHMARKS.md) | | |
| Benchmarks against Obsidian Web Clipper | done, see [docs/BENCHMARKS.md](docs/BENCHMARKS.md) | | |
| Chrome Web Store | a first 1.9.0 was submitted on 2026-12-29; the changes since then are not in it. Texts: [docs/STORES.md](docs/STORES.md) | the review of the store | 1 h |
| Firefox Add-ons | the package is built and tested in Firefox 162 (button, preview, idle times, 119 pages in a row, notes into the real Obsidian); a signed test version works, also after a restart. A first 1.9.0 was submitted on 2026-12-29; the changes since then are not in it | the review of Mozilla | 1 h |
| Brave, Vivaldi, Edge, Opera with the program | registered by the installer, not tested. The store version ran in Edge and Brave on Windows | | 1 h each |
| Computers with ARM processors | open | a device or CI for testing | half a day |
| Tidy up temporary files after a power cut | done | | |

## Later, only if wanted

- For the store version: recognise pages already saved after a click.
- Go on with an interrupted import after a restart. Today a second run skips what is already there.
- A command line for stored HTML files. The host program already does the work, only reading files is missing.

## Not planned

Own AI models or chat, cloud sync, accounts, an own knowledge base or editor, a permanent background service, a plugin system, a second variant of the product, a rewrite.

## Decisions

- **Install with one click, like Obsidian Web Clipper**. The store version hands notes to Obsidian through its `obsidian://` address, as the Web Clipper does. Nobody has to install a program.
- **One extension.** The store packages have the same code and only lack the permission for the host program. With the program, on Linux, there is more: "already saved", rules for single websites, and undo for every note.
- **Blood stays at version 0.0.28** and is pinned. Updates happen on purpose, with the comparison in `tools/compare.mjs`.
- **WebAssembly** reads the pages in the store version, because it was measured to be clearly faster with the same result, see [docs/DESIGN.md](docs/DESIGN.md). With the program for Linux it is not used.
- **Free and open source under MIT**.
