# Benchmarks

knips against the Obsidian Web Clipper, measured on 2027-01-02, and knips 1.9.0 against eight other extensions, measured on 2026-12-29 and 2026-12-30.
The programs are in [tools/benchmark](https://github.com/Project-Sanguine/knips/tree/main/tools/benchmark), the raw numbers in
[benchmarks](https://github.com/Project-Sanguine/knips/tree/main/benchmarks).

The newest part is [Window against window](#window-against-window). Everything after it is from 2026 and from another computer, and most of it was
measured before 1.9.0 was finished: before the faster reader and before "Save directly".
Newer than the rest are [the usual pages, measured again](#usual-pages-measured-again) on 2026-12-31, [Save directly](#save-directly) and the second row of [the full folders](#a-full-folder).
"knips from the store" means the way through Obsidian, unless "saves directly" is added. Compare only inside one table.

**In the parts from 2026 the Obsidian Web Clipper looks slower than it has to be.** Its icon was not pinned to the toolbar, as after every
installation. Chromium then moves the icon there first, and the window opens about 250 milliseconds later. And knips saved without its window, which
was the default until 1.9.3. The part from 2027 compares both with a window and a pinned icon.

**In short**

- The window of knips had the whole note after 79, 89 and 201 milliseconds on a blog post, a news article and a long encyclopedia article, the one of
  the Obsidian Web Clipper after 261, 313 and 1,232. That is 3 to 6 times as long on the six usual pages.
  After a pause, as in everyday use, it is 109, 124 and 238 milliseconds against 319, 364 and 1,312, or 2.9 to 5.5 times as long.
- With both buttons pressed at once, the note was in Obsidian after 363, 397 and 520 milliseconds, with the Web Clipper after 536, 585 and 1,550.
  Some 300 of them pass after the button, with knips up to 400 on long pages.
- With its program for Linux, knips had the lowest median in Chromium on all six usual pages and at all six sizes. On short
  pages LLMFeeder and cpdown are so close (6 to 36 milliseconds) that nobody can feel a difference; for LLMFeeder on the blog post and the news article the numbers do not even show one.
- Through Obsidian, the version for the stores is on short pages **much slower** than LLMFeeder, cpdown,
  MarkSnip and .MD this page, which only download a file or copy the text: 0.4 to 0.5 seconds against 0.03 to 0.2.
  On the README of 690 KB the first two and .MD this page are faster as well, and only on the encyclopedia article and on Wikipedia is it faster than LLMFeeder, which took 1.16 and 1.25 times as long there in the run of 2026-12-31.
  Nearly all of that is the hand-over to Obsidian, not the reading.
- At 10 MB knips was the only one that finished within 30 seconds. At 5 MB three others finished every time as well, in 15 to
  18 seconds instead of 0.9 (program) or 2.1 (store).
- The notes are at least as good as those of the Obsidian Web Clipper: knips uses its rules and corrects some of them. They are not perfect: see
  [where others are better](#where-others-are-better).

## Window against window

Measured on 2027-01-02 on a laptop (Intel i7-10810U, 16 GB, on mains power) with the knips after 1.9.5 and the Obsidian Web Clipper 1.8.6. Since 1.9.4 a
click on knips opens a window too. Both were started by a command to the browser that does the same as a click on their button, and both icons were pinned. 15 measured
clicks for each number after 2 that do not count, all in random order. All 1,080 clicks gave a finished note. In brackets the 90th percentile.

"Button ready" is the moment when the button for saving can be used and there is text in the window. "Whole note" is when all of the text is there and drawn.
knips shows the start of a long note first, so for knips these are two different moments. The Web Clipper shows everything at once.

| Median (P90), ms | Blog post, 2 KB | News article, 50 KB | Guardian article, 375 KB | GitHub README, 690 KB | Long encyclopedia article, 560 KB | Wikipedia "Bridge", 2 MB |
|---|---:|---:|---:|---:|---:|---:|
| **knips**, button ready | 54 (65) | 59 (70) | 81 (87) | 109 (116) | 115 (136) | 194 (204) |
| **knips**, whole note | 79 (94) | 89 (102) | 110 (119) | 139 (150) | 201 (225) | 276 (302) |
| Obsidian Web Clipper, button ready | 234 (261) | 284 (301) | 304 (318) | 485 (499) | 1,203 (1,267) | 1,457 (1,516) |
| Obsidian Web Clipper, whole note | 261 (281) | 313 (322) | 334 (349) | 509 (526) | 1,232 (1,297) | 1,478 (1,539) |

| Obsidian Web Clipper, times as long as knips (95 % interval) | Blog post | News article | Guardian | GitHub README | Encyclopedia | Wikipedia |
|---|---:|---:|---:|---:|---:|---:|
| Button ready | 4.3 (3.8–4.8) | 4.8 (4.2–5.1) | 3.8 (3.6–4.2) | 4.4 (4.2–5.4) | 10.5 (9.3–10.9) | 7.5 (7.3–8.0) |
| Whole note | 3.3 (2.9–3.4) | 3.5 (3.2–3.6) | 3.0 (2.9–3.4) | 3.7 (3.5–4.2) | 6.1 (5.7–6.3) | 5.3 (5.1–5.6) |

**After a pause.** Chromium stops the background script of an extension after 30 quiet seconds, so most clicks in everyday use look like this:

| Median (P90), ms | Blog post | News article | Guardian | GitHub README | Encyclopedia | Wikipedia |
|---|---:|---:|---:|---:|---:|---:|
| **knips**, button ready | 85 (93) | 93 (104) | 108 (114) | 152 (155) | 144 (155) | 221 (233) |
| **knips**, whole note | 109 (121) | 124 (131) | 132 (144) | 177 (189) | 238 (247) | 310 (321) |
| Obsidian Web Clipper, button ready | 298 (317) | 356 (369) | 381 (385) | 557 (570) | 1,281 (1,305) | 1,514 (1,559) |
| Obsidian Web Clipper, whole note | 319 (333) | 364 (382) | 395 (401) | 564 (583) | 1,312 (1,336) | 1,531 (1,568) |

**To the saved note.** A robot pressed the button of the window in the first possible moment, which no person can do:

| Median (P90), ms | Blog post | News article | Guardian | GitHub README | Encyclopedia | Wikipedia |
|---|---:|---:|---:|---:|---:|---:|
| **knips**, through Obsidian | 363 (370) | 397 (405) | 385 (399) | 446 (457) | 520 (540) | 589 (607) |
| Obsidian Web Clipper, to Obsidian | 536 (557) | 585 (606) | 615 (646) | 796 (823) | 1,550 (1,581) | 1,796 (1,833) |
| **knips**, in a folder | 63 (77) | 76 (87) | 88 (100) | 135 (145) | 193 (216) | 214 (298) |
| Obsidian Web Clipper, to a file | 248 (266) | 307 (316) | 333 (343) | 519 (533) | 1,264 (1,283) | 1,516 (1,545) |
| **knips** without the window, through Obsidian | 321 (332) | 360 (385) | 354 (368) | 405 (415) | 411 (424) | 472 (500) |
| **knips** without the window, in a folder | 27 (36) | 27 (50) | 44 (55) | 83 (97) | 83 (101) | 159 (178) |

The Web Clipper took 1.5 to 3 times as long to Obsidian and 3.8 to 6.5 times as long to a file, without the Wikipedia page: there the clicks of knips fell into two groups, around 200 and 280
milliseconds, so its 7.1 times are not certain. Through Obsidian the difference is smaller,
because after the button another 290 to 310 milliseconds pass with the Web Clipper and 300 to 400 with knips. On long pages knips first puts the rest of the note
into the window, which the Web Clipper did before. A file of the Web Clipper goes to the folder for downloads.

**Before and after.** The same runs had a knips without the changes for speed that came after 1.9.5:

| Median, ms | Blog post | News article | Guardian | GitHub README | Encyclopedia | Wikipedia |
|---|---:|---:|---:|---:|---:|---:|
| Button ready, before | 63 | 81 | 85 | 138 | 223 | 318 |
| Button ready, after | 54 | 59 | 81 | 109 | 115 | 194 |
| Whole note, before | 88 | 108 | 112 | 159 | 248 | 344 |
| Whole note, after | 79 | 89 | 110 | 139 | 201 | 276 |

On the blog post and the Guardian article this run shows no clear difference between before and after.

These numbers are from a build before the option to save pictures. A second run with 10 clicks compared it with the one after, on the blog post, the encyclopedia article and
the Wikipedia page, and showed no clear difference (`again.jsonl`). The file in a folder with the window took 265 and 273 milliseconds on the Wikipedia page there, instead of 214.

**The shortcut of the Obsidian Web Clipper** ("Quick clip") saves with one key. It waits a fixed 500 milliseconds and then saves what is there by then.
10 tries for each page, started with the key:

| Finished notes of 10 | Blog post | News article | Guardian | GitHub README | Encyclopedia | Wikipedia |
|---|---:|---:|---:|---:|---:|---:|
| Icon pinned to the toolbar | 10 | 10 | 10 | 10 | 0 | 0 |
| Icon not pinned, as after the installation | 8 | 0 | 0 | 0 | 0 | 0 |

The other notes were empty. A finished one was in Obsidian after 0.8 seconds. An earlier version of this page said that the shortcut gave an empty note or none in all
180 tries. That was on the other computer and without a pinned icon. With 2.5 seconds instead of 0.5 in a copy of the
extension, all ten notes were complete there (`quick-clip-2500.jsonl`). In Firefox it was not tested.

Raw numbers: [benchmarks/2027-01-02](https://github.com/Project-Sanguine/knips/tree/main/benchmarks/2027-01-02).

## What was compared

This is about the parts from 2026. Every time starts with a key press, or for some extensions with their button, and ends when the finished file is in its folder. cpdown has no file,
there the end is the text in the clipboard. In Chromium the Obsidian Web Clipper, .MD this page and cpdown, and in Firefox .MD this page and
Page to Markdown, were started by a command to the browser that does the same as a click on their button; no mouse was involved.

| Extension | Version | What one action does |
|---|---|---|
| knips with the program | 1.9.0 | one key; the program writes the note into a folder |
| knips from the store | 1.9.0 | one key; Obsidian gets the note and writes it into the vault |
| [Obsidian Web Clipper](https://github.com/obsidianmd/obsidian-clipper) | 1.8.6, the newest on 2026-12-30 (the stores of Chrome and Firefox still had 1.8.5) | opens a window; a second click saves. Measured with a robot that presses that button in the first possible moment, once to a file and once to Obsidian |
| MarkSnip (successor of MarkDownload) | 5.3.0, Firefox 5.2.0 | one key; file in the folder for downloads. Its template with properties was switched on, by default it is off |
| Markdown Web Clipper | 0.16.0 | one key; file in the folder for downloads |
| .MD this page | 2.0.0 | one click, set to download; file in the folder for downloads |
| LLMFeeder | 2.2.1 | one key; file in the folder for downloads |
| cpdown | 1.3.14 | one click; clipboard |
| Page to Markdown (Firefox) | 4.7.3 | one click; file in the folder for downloads |
| SingleFile | 1.51.1 | saves HTML, so it is only in the table of requests |

Everything else had its default settings. Markdown Web Clipper got its key by hand in Chromium.

These are not all the same job. A file in the folder for downloads is not a note in a vault: somebody still has to move
it. The fair pairs are knips and the Obsidian Web Clipper. The others show how fast it could be.

Obsidian was already running with an empty vault, and the question of the browser whether it may open Obsidian was answered
beforehand. If Obsidian has to start first, both ways through it take longer; that was not measured.

The time a person needs to read a window and to press the second button is **not** in any number.

Left out: Joplin, SiYuan, Trilium, Memos, Karakeep and Zotero need their own application. Brave is not measured.
In Firefox knips has no program.

## Usual pages, measured again

On 2026-12-31, shortly before 1.9.1 and with the faster reader, in one run for all rows: 30 measured clicks for each number after 5 that do not count.
All 1,080 clicks gave a finished note. In brackets the 90th percentile, here interpolated between two clicks; the other tables have the time of a real click.

| Median (P90), ms | Blog post, 2 KB | News article, 50 KB | Guardian article, 375 KB | GitHub README, 690 KB | Long encyclopedia article, 560 KB | Wikipedia "Bridge", 2 MB |
|---|---:|---:|---:|---:|---:|---:|
| **knips from the store, saves directly** | 27 (87) | 24 (50) | 35 (64) | 76 (111) | 112 (146) | 218 (245) |
| **knips with the program** | 27 (62) | 31 (65) | 41 (56) | 77 (109) | 94 (135) | 204 (229) |
| **knips from the store**, through Obsidian | 408 (493) | 471 (537) | 439 (530) | 517 (650) | 532 (610) | 647 (734) |
| LLMFeeder | 32 (53) | 57 (98) | 77 (101) | 186 (219) | 615 (688) | 811 (1,019) |
| Obsidian Web Clipper, to a file | 605 (641) | 681 (720) | 681 (735) | 941 (1,058) | 1,955 (2,009) | 2,282 (2,511) |
| Obsidian Web Clipper, to Obsidian | 1,004 (1,099) | 1,060 (1,115) | 1,083 (1,151) | 1,340 (1,514) | 2,404 (2,706) | 2,699 (2,920) |

The times of the Obsidian Web Clipper contain the quarter of a second for its icon, and knips had no window here. For these two see
[Window against window](#window-against-window). LLMFeeder took 2.2 to 5.5 times as long as knips saving directly; on the blog post the
numbers show no difference (95 % interval 0.7 to 1.3).

Some single clicks were much slower: the slowest one of knips with the program took 1.6 seconds, on the news article.
Templates in the options came after this run. Raw numbers: [benchmarks/2026-12-31](https://github.com/Project-Sanguine/knips/tree/main/benchmarks/2026-12-31).

## Usual pages, all extensions

Chromium 159, 30 measured clicks for each number after 5 that do not count. In brackets the 90th percentile.

| Median (P90), ms | Blog post, 2 KB | News article, 50 KB | Guardian article, 375 KB | GitHub README, 690 KB | Long encyclopedia article, 560 KB | Wikipedia "Bridge", 2 MB |
|---|---:|---:|---:|---:|---:|---:|
| **knips with the program** | 28 (65) | 43 (72) | 50 (81) | 108 (138) | 125 (150) | 224 (258) |
| **knips from the store** | 415 (557) | 476 (626) | 477 (576) | 574 (656) | 627 (696) | 730 (971) |
| LLMFeeder | 35 (60) | 60 (85) | 82 (114) | 184 (222) | 573 (667) | 773 (877) |
| cpdown (clipboard only) | 34 (69) | 67 (102) | 86 (113) | 317 (352) | 692 (791) | 1,104 (1,394) |
| MarkSnip | 44 (56) | 97 (120) | 183 (261) | 2,153 (2,473) | 2,009 (2,218) | 3,278 (3,906) |
| .MD this page | 157 (181) | 202 (228) | 212 (238) | 379 (443) | 1,175 (1,298) | 1,390 (1,644) |
| Markdown Web Clipper | 644 (769) | 692 (748) | 731 (776) | 891 (929) | 1,359 (1,565) | 1,623 (1,954; 1 of 30 failed) |
| Obsidian Web Clipper, to a file | 577 (616) | 662 (726) | 680 (736) | 907 (994) | 1,850 (2,154) | 2,228 (2,557) |
| Obsidian Web Clipper, to Obsidian | 988 (1,123) | 1,054 (1,187) | 1,084 (1,227) | 1,290 (1,409) | 2,211 (2,598) | 2,594 (2,884) |

The clicks of one extension were some 20 seconds apart, so in about a third of them the browser had already stopped the
background script. That happens to everybody after a pause: for knips with the program it means 65 instead of 25 milliseconds on
the blog post. See [First click](#first-click).

| Times as long as knips (95 % interval) | Blog post | News article | Encyclopedia |
|---|---:|---:|---:|
| Obsidian Web Clipper, to Obsidian ÷ knips with the program | 35.1 (27.1–41.2) | 24.5 (16.2–28.1) | 17.7 (16.4–19.8) |
| Obsidian Web Clipper, to a file ÷ knips with the program | 20.5 (15.7–24.0) | 15.4 (10.3–17.5) | 14.8 (13.8–16.8) |
| LLMFeeder ÷ knips with the program | 1.25 (0.97–1.56) | 1.41 (0.92–1.69) | 4.6 (4.1–5.1) |
| Obsidian Web Clipper, to Obsidian ÷ knips from the store | 2.4 (2.1–2.5) | 2.2 (2.1–2.4) | 3.5 (3.3–3.8) |
| Obsidian Web Clipper, to a file ÷ knips from the store | 1.39 (1.23–1.46) | 1.39 (1.32–1.46) | 3.0 (2.8–3.3) |
| LLMFeeder ÷ knips from the store | 0.08 (0.07–0.10) | 0.13 (0.11–0.14) | 0.91 (0.82–0.98) |

An interval that contains 1.0 means: no difference shown.

## Save directly

The settings call this "In a folder" since 1.9.3.

In Chrome and Edge the version for the stores can write the note into a folder itself. These two runs are newer than the
table above, with later builds of 1.9.0, so compare only inside one table.

Against the Obsidian Web Clipper, 15 measured clicks for each number after 2 that do not count:

| Median (P90), ms | Blog post | News article | Encyclopedia |
|---|---:|---:|---:|
| **knips from the store, saves directly** | 24 (58) | 25 (77) | 98 (111) |
| **knips from the store**, through Obsidian | 375 (461) | 433 (600) | 496 (581) |
| Obsidian Web Clipper, to a file | 581 (651) | 637 (685) | 1,794 (2,254) |
| Obsidian Web Clipper, to Obsidian | 976 (1,477) | 986 (1,198) | 2,189 (2,902) |

| Times as long as knips saving directly (95 % interval) | Blog post | News article | Encyclopedia |
|---|---:|---:|---:|
| Obsidian Web Clipper, to a file | 24 (16–36) | 25 (12–27) | 18 (17–21) |
| Obsidian Web Clipper, to Obsidian | 40 (26–61) | 39 (19–43) | 22 (20–24) |

Not the same job in the last row: there Obsidian opens and shows the note, which "Save directly" leaves out. The fair pair is the file.

Against the two fastest others and the program, 20 measured clicks after 3 that do not count:

| Median (P90), ms | Blog post | News article | Encyclopedia |
|---|---:|---:|---:|
| **knips from the store, saves directly** | 23 (46) | 24 (53) | 101 (116) |
| **knips with the program** | 23 (36) | 30 (41) | 88 (102) |
| **knips from the store**, through Obsidian | 399 (495) | 431 (585) | 514 (553) |
| LLMFeeder | 28 (37) | 53 (65) | 569 (704) |
| cpdown (clipboard only) | 30 (40) | 66 (80) | 688 (748) |

On the blog post the numbers show no difference to LLMFeeder and cpdown (intervals 0.94–1.65 and 0.98–1.74). On the news article LLMFeeder took 2.2
times as long (1.4–2.4), on the encyclopedia 5.7 times (5.3–6.1).
Raw numbers: `direct-clipper.jsonl` and `direct.jsonl`.

## By size

Generated pages, 10 clicks for each number (5 from 5 MB on) after one that does not count. "Failed": no finished note
within 30 seconds; after three failures in a row the rest was not tried. These are stress tests; pages of more than 2 MB are rare.

| Median, ms | 10 KB | 100 KB | 500 KB | 1 MB | 5 MB | 10 MB |
|---|---:|---:|---:|---:|---:|---:|
| **knips with the program** | 26 | 67 | 108 | 204 | 865 | 2,292 |
| **knips from the store** | 395 | 480 | 526 | 755 | 2,062 | 4,159 |
| LLMFeeder | 44 | 93 | 437 | 1,192 | 14,886 | failed |
| cpdown (clipboard only) | 52 | 115 | 472 | 1,304 | 16,187 | failed |
| MarkSnip | 60 | 712 | 14,434 | failed | failed | failed |
| .MD this page | 165 | 242 | 783 | 2,057 | 29,325 (1 of 4 tries) | failed |
| Markdown Web Clipper | 647 | 726 | 1,195 | 2,164 | 17,831 | failed |
| Obsidian Web Clipper, to a file | 570 | 709 | 1,504 | 3,018 | failed | failed |

## Firefox

Firefox 162, 30 clicks for each number after 5 that do not count.

| Firefox, median (P90), ms | Blog post | News article | Encyclopedia |
|---|---:|---:|---:|
| **knips from the store** | 309 (363) | 333 (382) | 480 (565) |
| LLMFeeder | 28 (34) | 71 (84) | 1,475 (1,623) |
| Page to Markdown | 32 (52) | 97 (129) | 1,856 (2,126) |
| MarkSnip | 67 (80) | 129 (155) | 2,000 (2,180) |
| .MD this page | 107 (116) | 183 (218) | 2,304 (2,605) |
| Markdown Web Clipper | 675 (777) | 703 (797) | 1,245 (1,459) |
| Obsidian Web Clipper, to Obsidian | 639 (888) | 728 (858) | 2,141 (2,471) |

## Where the time of the store version goes

| knips from the store, ms after the key | page sent | note ready | file written | share of Obsidian and the hand-over |
|---|---:|---:|---:|---:|
| Blog post | 10 | 12 | 370 | 97 % |
| News article | 10 | 21 | 423 | 95 % |
| Encyclopedia | 24 | 148 | 519 | 71 % |
| 1 MB | 30 | 297 | 692 | 57 % |
| 5 MB | 101 | 1,508 | 1,948 | 23 % |

On Linux every address for Obsidian starts a second Obsidian for a moment, which passes the note on to the first. That is
probably most of the hand-over. macOS works in another way, so the share can be different there.

These clicks followed each other closely. After a pause the browser has stopped the background script, which adds some
75 milliseconds (next table). knips sets its badge 1 to 3 milliseconds after the key press (at most 5).

## First click

| News article, median, ms | first click after the browser start | background script was stopped | right after another click |
|---|---:|---:|---:|
| **knips with the program** | 68 | 65 | 29 |
| **knips from the store** | 518 | 484 | 410 |
| LLMFeeder | 145 | 103 | 51 |
| cpdown (clipboard only) | 137 | 87 | 56 |
| MarkSnip | 244 | 117 | 80 |
| .MD this page | 256 | 249 | 186 |
| Markdown Web Clipper | 861 | 690 | 672 |
| Obsidian Web Clipper, to a file | 811 | 812 | 611 |
| Obsidian Web Clipper, to Obsidian | 1,153 | 1,153 | 961 |

## What the program in Blood brings

The same click with the same way of saving, only read by [Defuddle](https://github.com/kepano/defuddle) (JavaScript)
instead of the port of its rules in Blood:

| Click to file, median, ms | Blog post | Encyclopedia | 1 MB | 5 MB | 10 MB |
|---|---:|---:|---:|---:|---:|
| knips with the program | 28 | 125 | 204 | 865 | 2,292 |
| knips with the program, read by Defuddle | 131 | 1,099 | 1,181 | 18,463 | failed |
| knips from the store | 415 | 627 | 755 | 2,062 | 4,159 |
| knips from the store, read by Defuddle | 514 | 1,511 | 1,606 * | 21,092 * | failed * |

\* From another run with 10 clicks, where knips from the store took 692 and 1,948 ms. At 10 MB it was tried twice.

Some pages are always read by Defuddle, in both versions: YouTube, LinkedIn, Threads, The New York Times, Bilibili, chats with
AI, and selected text. This compares two programs, not two languages: the port also has a page model of its own. The program needs 5 ms to
start; the program alone reads and saves the blog post in 12 ms and a page of 1 MB in 135 ms, with at most 19 MB of memory.
The big step on short pages is that nobody has to wait for Obsidian. The store version uses the same reader as WebAssembly.

### A full folder

knips looks for earlier notes of the same page, so a full folder costs time:

| Notes already in the folder | 0 | 100 | 1,000 | 5,000 | 20,000 |
|---|---:|---:|---:|---:|---:|
| knips with the program, news article, median ms | 34 | 35 | 40 | 59 | 140 |
| The same after the faster search (`vault-after.jsonl`) | 25 | 27 | 29 | 36 | 70 |

## Processor, memory, page load

|  | Processor time, blog | encyclopedia | Highest extra memory, blog | encyclopedia | Idle memory | Page load, encyclopedia |
|---|---:|---:|---:|---:|---:|---:|
| **knips with the program** | 56 ms | 153 ms | 1.3 MB | 16 MB | 0.7 MB | +10 ms |
| **knips from the store** | 938 ms | 1,442 ms | 77 MB | 100 MB | 8.9 MB | ±2 ms |
| LLMFeeder | 450 ms | 1,160 ms | 13 MB | 97 MB | 15 MB | +58 ms |
| cpdown (clipboard only) | 131 ms | 1,328 ms | 1.4 MB | 133 MB | 314 MB | +568 ms |
| MarkSnip | 358 ms | 3,096 ms | 6.3 MB | 120 MB | 34 MB | +5 ms |
| .MD this page | 487 ms | 1,793 ms | 15 MB | 128 MB | 21 MB | ±2 ms |
| Markdown Web Clipper | 428 ms | 1,273 ms | 9.3 MB | 93 MB | 8.0 MB | ±0 ms |
| Obsidian Web Clipper, to a file | 945 ms | 2,776 ms | 38 MB | 176 MB | 24 MB | +49 ms |

Processor time and extra memory are for the whole browser, plus the program or Obsidian where those take part. The store version
of knips looks expensive on a short page because of the hand-over: read by Defuddle it needs about as much, with the program next to
nothing. Idle memory is what the browser needs more
with five open tabs, median of three rounds; differences below some 6 MB are noise. Nobody used noticeable
processor time without a click. Page load is the time to the load event; differences below some 10 ms are noise, and knips runs
nothing when a page loads. With cpdown the page was visible as early as without it. All of this is from Chromium.

| 100 different pages in a row | failed | clicks 1–10, ms | clicks 91–100, ms | memory before | after 100 | a while later |
|---|---:|---:|---:|---:|---:|---:|
| .MD this page | 0 | 239 | 228 | 204 MB | 203 MB | 193 MB |
| cpdown (clipboard only) | 0 | 89 | 91 | 206 MB | 206 MB | 177 MB |
| **knips from the store** | 0 | 400 | 390 | 423 MB | 527 MB | 439 MB |
| LLMFeeder | 0 | 68 | 71 | 207 MB | 206 MB | 184 MB |
| MarkSnip | 0 | 94 | 88 | 236 MB | 331 MB | 231 MB |
| **knips with the program** | 0 | 28 | 28 | 210 MB | 195 MB | 172 MB |
| Markdown Web Clipper | 0 | 690 | 681 | 223 MB | 239 MB | 224 MB |
| Obsidian Web Clipper, to a file | 0 | 674 | 669 | 205 MB | 249 MB | 217 MB |

One run for each extension, so every memory value is a single reading.
With "from the store" the memory of Obsidian is included. It falls again after a rest, so there is no sign of a leak in 100 pages.

Packed for Chrome, knips has 0.9 MB for the store and 1.9 MB with the program. LLMFeeder has 0.4 MB, the Obsidian Web Clipper
4.4 MB, the others between 1.4 and 1.9 MB. For Firefox Page to Markdown has 0.2 MB and .MD this page 4.2 MB.

## Requests

| Requests | idle for 60 s | click on the blog post | click on the news article |
|---|---:|---:|---:|
| **knips with the program** | 0 | 0 | 0 |
| **knips from the store** | 0 | 0 | 0 |
| Markdown Web Clipper | 0 | 0 | 0 |
| cpdown (clipboard only) | 0 | 0 | 0 |
| Obsidian Web Clipper, to a file | 0 | 1 | 4 |
| MarkSnip | 0 | 1 | 3 |
| .MD this page | 0 | 1 | 4 |
| LLMFeeder | 0 | 1 | 4 |
| SingleFile (saves HTML) | 0 | 2 | 6 |

The requests at a click are for pictures of the page, from the server of the page. No extension sent anything
elsewhere. Requests that Chromium itself makes are not counted. The pages were local, so requests that depend on a real website
are not in this table: at a click knips also asks YouTube, Reddit, X and a few others for content, see [PRIVACY.md](../PRIVACY.md).

## Quality of the notes

30 pages: 14 made for this test, for which it is known what belongs in the note, and 16 real ones, for which that was written
down before any note was seen. One note of each extension for each page. Seven of the 14 imitate GitHub, Reddit, YouTube, Wikipedia and X, and
the two for X come from the tests of knips. That can favour knips and the Obsidian Web Clipper.

| 30 pages | pages with all checked passages | pages with clutter | heading levels | code | language of code | wrong languages | links | pictures | title / author / date as properties |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **knips**, every way | 29 | 1 | 100 % | 100 % | 100 % | 0 | 100 % | 99 % | 26/26 · 14/17 · 13/13 |
| Obsidian Web Clipper | 28 | 1 | 98 % | 100 % | 56 % | 0 | 98 % | 97 % | 25/26 · 14/17 · 13/13 |
| Markdown Web Clipper | 25 | 1 | 97 % | 100 % | 78 % | 0 | 97 % | 90 % | 25/26 · 12/17 · 13/13 |
| .MD this page | 26 | 2 | 98 % | 100 % | 56 % | 0 | 98 % | 91 % | 0/26 · 0/17 · 0/13 |
| cpdown | 26 | 1 | 95 % | 77 % | 0 % | 0 | 98 % | 86 % | 0/26 · 0/17 · 0/13 |
| LLMFeeder | 24 | 7 | 77 % | 81 % | 0 % | 0 | 91 % | 88 % | 0/26 · 0/17 · 0/13 |
| MarkSnip | 23 | 13 | 81 % | 80 % | 57 % | 24 | 89 % | 89 % | 0/26 · 10/17 · 0/13 |

The percentages are means over the pages that have such a thing: headings 20, code 10, language of code 9, links 19, pictures 16.
A heading that is missing counts as a wrong level. "Pages with clutter" have at least one piece of navigation, advertising or recommendations in the note. "Wrong languages" are blocks of code with the name of another
language. All ways of knips gave the same results.

knips was corrected with the help of these pages. The first run found faults that it shared with the Obsidian Web
Clipper, because it follows the same rules. Six of them were corrected, and then all extensions made their notes again.
So the 100 % say that these faults are gone, not that knips has none on other pages. The first run is in `quality.json`,
the one in the table in `quality-after.json`. What was corrected:

- Sections called "See also" were cut off with everything after them. "Stone Bridge" on Wikipedia lost 6 of 21 checked passages that way.
- Joined emoji like 👩‍👩‍👧‍👦 fell apart into four people.
- The language of code was missing in READMEs on GitHub and in the documentation of Python and React.
- Links inside a page stayed as `#listing-4-1`, which leads nowhere in a note. The table counts such links as right for everyone.
- A title could lose what followed a dash, although it was not the name of the website.
- One of four photos in an article of Ars Technica was missing.

In `quality.json` knips and the Obsidian Web Clipper lose the pictures in a GitHub README. For that run the server of the test
answered every request for a picture with one of 1 × 1 pixel, and both leave out pictures as small as an icon. For
`quality-after.json` it sent 800 × 500, and both kept all four that were checked.

### Where others are better

- A box with two recommended articles stayed in an article of Spiegel, also with the Obsidian Web Clipper. LLMFeeder and
  MarkSnip removed it, but also lost the picture of the article.

### Where knips and the Obsidian Web Clipper are better

- The transcript of a video, on a page that imitates YouTube: of the others only cpdown saved it as well.
- A long GitHub issue: MarkSnip and LLMFeeder kept 18 % of the checked passages.
- Title, author and date as properties for Obsidian. .MD this page writes them as text at the top instead; LLMFeeder and cpdown write no properties.

## Limits

- The part from 2027 ran on one laptop, everything else on one computer: Intel i7-7700, 32 GB. Both have Linux 7.3 (based on Arch) and btrfs. Windows and macOS were not tested.
- The network was not measured: all pages came from the same computer. Real pages were stored once and shown without their scripts.
- Every extension was alone in a fresh profile. Chromium had a window on a virtual screen of its own (Xvfb), so the time a graphics card and a monitor need is in no number. Without a window (15 clicks, only knips with the
  program, .MD this page and the Obsidian Web Clipper) the times were 6 to 12 % shorter for the two others and 26 to 39 % for knips.
  Part of that is not the window: these clicks followed each other within seconds, so no background script had been stopped.
- The percentages are only for these 30 pages.
- Other programs were open. Each click waited until the processor was at most a quarter busy, for up to 20 seconds.
  No outlier was removed.

## Do it yourself

Linux with systemd, Chromium, Xvfb, Python 3, OpenSSL, unzip, Node and Obsidian, and what [CONTRIBUTING.md](../CONTRIBUTING.md) names for
building knips. Without Obsidian add `--only=knips-program,owc-file,marksnip,mwc,mdthispage,llmfeeder,cpdown`. The browsers get throwaway profiles and
folders. Your own notes and profiles are not touched.

```
tools/release.sh
node tools/benchmark/rivals.mjs build/rivals
node tools/benchmark/run.mjs click --rivals=build/rivals --runs=5 --warm=1 --out=build/benchmark
node tools/benchmark/summary.mjs build/benchmark
```

The icons are pinned unless you add `--unpinned`. The tables from 2026 need that, and `knips-store-direct` is only measured if `--only` names it.
For [Window against window](#window-against-window):

```
node tools/benchmark/run.mjs click --rivals=build/rivals --trigger=button --only=knips-store-preview,owc-window --runs=15 --warm=2 --out=build/window
```

`--asleep` stops the background script before each click. The rows to the saved note are `knips-store-button,knips-store-direct-button,owc-file,owc-obsidian`
and, without the window, `knips-store,knips-store-direct`.

The first commands are the short pass of the usual pages. Without `--runs` and `--warm` it is the long one: about 50 minutes here, or an hour and a half
with three stored real pages (`--corpus=FOLDER`). The other suites are at the top of
[run.mjs](https://github.com/Project-Sanguine/knips/blob/main/tools/benchmark/run.mjs), Firefox has [firefox.mjs](https://github.com/Project-Sanguine/knips/blob/main/tools/benchmark/firefox.mjs). The stored real pages belong to
others and are not in the repository; [record.mjs](https://github.com/Project-Sanguine/knips/blob/main/tools/benchmark/record.mjs) stores your own.
