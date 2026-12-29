# Benchmarks

Measured on 2026-12-29 with `tools/benchmark.mjs`: knips 1.9.0 and Obsidian Web Clipper 1.8.6 in Chromium 159,
Intel i7-7700, Linux, notes on btrfs. 10 runs for each page after 2 that do not count. Other programs were
running (load average 4 to 10 on 8 threads), so treat differences of a few milliseconds as noise.

## What is compared

The two do not do the same thing after a click:

- **knips with the program for Linux**: from the click until the finished note is in the folder.
- **knips, read in the browser**: the same, but the page is read by Defuddle in the browser. That happens when the
  program refuses a page. The version for the stores has [numbers of its own](#the-version-for-the-stores).
- **Web Clipper**: from the click until its window shows the text and can be used. Saving needs another click,
  which is not in the time. The Web Clipper also has a shortcut that saves without that click; it was not measured.

The browsers had no network. Scripts of the pages did not run. Two of the pages are generated, four are stored
test pages from `test/pages`.

## Time in milliseconds, median (9 of 10 runs were at most)

| Page | HTML | knips with the program | knips, read in the browser | Web Clipper, window ready |
|---|---|---|---|---|
| Small page | 1 KB | 28 (42) | 100 (111) | 565 (605) |
| GitHub issue | 2 KB | 25 (29) | 112 (121) | 554 (607) |
| X article, older view | 2 KB | 25 (30) | 97 (107) | 571 (583) |
| X article, view since December 2026 | 5 KB | 25 (33) | 118 (123) | 568 (593) |
| Long news article | 46 KB | 32 (37) | 166 (190) | 632 (663) |
| Very long encyclopedia article | 550 KB | 113 (128) | 1127 (1284) | 1938 (2063) |

With 5000 notes in the folder the small page took 72 ms with the program, because knips looks for an earlier note
of the page. With a background script that had been stopped it took 35 ms, the Web Clipper 703 ms.

## The version for the stores

It reads pages with WebAssembly and hands the note to Obsidian. The time is from the click until the address for
Obsidian is ready. How long Obsidian then takes to write the note was not measured, neither for knips nor for the Web
Clipper. Milliseconds, median of 11 clicks after the first one; load average 7 to 9.

| Page | HTML | Defuddle, first click | median | WebAssembly, first click | median |
|---|---|---|---|---|---|
| Small page | 1 KB | 100 | 20 | 55 | 7 |
| Long news article | 46 KB | 195 | 51 | 49 | 23 |
| Very long encyclopedia article | 550 KB | 1348 | 1280 | 228 | 181 |

Here all clicks were on the same loaded page, so the medians do not compare with the other tables, where each click
was on a fresh page. The first click on the small page includes compiling the WebAssembly. These numbers come from a
script that is not in the repository.

## Processor time and memory

| Page | | knips with the program | knips, read in the browser | Web Clipper |
|---|---|---|---|---|
| Small page | processor time | 60 ms | 140 ms | 610 ms |
| | JavaScript memory added | 0.4 MB | 1.8 MB | 10.6 MB |
| Very long encyclopedia article | processor time | 140 ms | 1380 ms | 2410 ms |
| | JavaScript memory added | 1.8 MB | 6.8 MB | 18.7 MB |

The program itself needed 5 to 14 MB while it ran. It ends after each click.

Unpacked, the extension has 0.7 MB, the program 2.7 MB and the Web Clipper 19.7 MB. The store version has 2.9 MB.

## Is the text the same?

On five of the six pages the text was the same, line by line. Both use Defuddle, or in the program a port of its
rules. On the X article in the view since December 2026 the Web Clipper only got the text of an embedded post, knips
got the article. That page is a small rebuilt example, so it says something about this one layout and nothing
about X in general.

## A longer run on a busy computer

The same script with 20 runs per page, on the same day at 03:31, with three more saved pages. Those three are not in
the repository, because their texts belong to others. The load average was between 4 and 20, so this is not a clean
measurement. Median / 90th percentile in milliseconds. "Page script" is the time from the click until the program
is called, "program" from there until the file is in the folder, including the start of the program.

| Page | HTML | knips with the program | page script | program | knips, read in the browser | Web Clipper, window ready |
|---|---|---|---|---|---|---|
| Small page | 1 KB | 28 / 38 | 9 / 15 | 17 / 27 | 132 / 204 | 660 / 737 |
| GitHub issue | 2 KB | 30 / 59 | 9 / 18 | 21 / 48 | 128 / 184 | 607 / 714 |
| X article, older view | 2 KB | 30 / 186 | 8 / 10 | 21 / 179 | 113 / 170 | 600 / 679 |
| X article, view since December 2026 | 5 KB | 33 / 671 | 9 / 11 | 23 / 663 | 158 / 1639 | 605 / 685 |
| Long news article | 46 KB | 85 / 587 | 13 / 43 | 57 / 567 | 238 / 572 | 750 / 1236 |
| Very long encyclopedia article | 550 KB | 130 / 332 | 34 / 113 | 98 / 184 | 1454 / 2958 | 2071 / 4501 |
| The Guardian, article (local) | 375 KB | 49 / 57 | 21 / 28 | 27 / 30 | 206 / 261 | 698 / 761 |
| GitHub, long issue (local) | 931 KB | 84 / 123 | 42 / 72 | 44 / 56 | 190 / 294 | 797 / 1153 |
| Wikipedia, short article (local) | 30 KB | 38 / 57 | 12 / 18 | 26 / 31 | 223 / 383 | 701 / 1207 |

- knips can be slow at times: the slowest click with the program took 1.6 seconds. In the 90th percentiles nearly all
  of the extra time is after the program is called. knips waits until the disk has the note, and the disk was busy,
  which is the likely reason. The Web Clipper does not write to the disk in the measured time.
- On the small page the program used 3 ms of processor time, but took 19 ms.
- On the long GitHub issue the way with the program added more JavaScript memory (6.4 MB) than reading in the
  browser (2.2 MB), because the whole page is sent to the program. The Web Clipper added 12.0 MB.
- The texts of the three local pages were the same in knips and the Web Clipper, too.

## What this does not show

- **Saving with the Web Clipper.** That needs Obsidian, through an `obsidian://` address or the clipboard. The script
  stops before it. The times of both therefore end at different points and are no race to the same goal.
- **A browser with a screen.** Everything ran in headless Chromium. Opening a window may take a different time there,
  and that is a large part of the time of the Web Clipper: a page of 1 KB already takes over half a second.
- **Other settings.** Both had their default template and an empty profile.
- **The network.** On X, both were offline. On the X article in the new view the Web Clipper did not try to ask
  another service for the text.
- **A second click on the same page.** Each click was on a freshly loaded page.
- **Playlists.** knips saves one note per video. The time depends on the network of YouTube and was not measured.
- **The highest memory of the browser.** The JavaScript memory is what was in use right after the click, median of
  three clicks. Only for the program the peak was measured.

## What the Web Clipper can do and knips cannot

Highlighting, a reader view, templates with many filters and their own editor, choice of vault and folder in the
window, and other languages.

## Do it yourself

```
tools/release.sh
node tools/benchmark.mjs --clipper=FOLDER_OF_THE_UNPACKED_WEB_CLIPPER
```

The unpacked Web Clipper is `obsidian-web-clipper-1.8.6-chrome.zip` from its
[releases](https://github.com/obsidianmd/obsidian-clipper/releases). `--runs=10` changes the number of runs, `--out=FOLDER`
keeps the raw numbers and the texts, and more saved pages can be named at the end. With 20 runs and nine pages it took
11 and a half minutes. The browsers get throwaway profiles and folders, and your notes are not touched.
