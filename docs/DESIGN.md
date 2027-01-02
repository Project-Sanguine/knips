# Design

## The two ways

This is about knips with the program for Linux. The version for the stores has the same two ways, without the program:
the page reader of the program runs as WebAssembly (`reader.wasm`, a compiled program inside the browser), `clip.js`
does what it refuses, and the note goes to Obsidian (`extension/obsidian.js`) or straight
into a folder ([Save directly](#save-directly), `extension/folder.js`).

A click on knips does this:

1. A small script in the page (`extension/page.js`) sends the HTML of the page to the host program, with a
   few facts only the browser knows: which elements are hidden, the sizes of pictures and the content of
   shadow roots (parts of web components).
2. The host program (`host/`, written in Blood) finds the article, makes Markdown, fills the template and
   writes the file. This is the **fast way**.
3. If it cannot do a page exactly like Defuddle, it refuses. Then `extension/clip.js` runs
   [Defuddle](https://github.com/kepano/defuddle) in the page and sends the finished text and fields to the
   host, which fills the template and writes the file. This is the **slow way**.

The rules for finding the article are ported from Defuddle 0.19.13, with Turndown 7.2.5 and mathml-to-latex
1.8.0. The rule for the port: the result is exactly the same, or the page is refused. So a missing rule costs
time, not correctness. Where Defuddle itself is wrong and knips corrects it, both ways do so: articles on X
(`withArticleNames`), formulas on Wikipedia (`giveSources` in `src/clip.js`), and what the list `CORRECTIONS` in
`tools/bundle.mjs` holds: HTTP headers in coloured code, line breaks in headings, texts like `<!--` that would hide the
rest of the note, "See also" sections, joined emoji, the language of code, links within a page, titles with a dash, and
pictures whose caption links to a social network. `test/pages/corrected.html` has an example of most of them.

Some pages always go the slow way: selected text, YouTube, Bilibili, LinkedIn, Threads, New York Times,
Gmail, AI chats (ChatGPT, Claude, Gemini, Grok) and some rare cases. YouTube and others have to load more
data with your sign-in, which the browser part can do.

The host program has its own rules for posts and comments on X, Reddit, Hacker News, GitHub, Bluesky,
Mastodon, Discourse forums, Substack, Medium, LWN, Wikipedia and LeetCode. On X, knips leaves out replies by
others and keeps the author's own follow-up posts.

## Why a native program

- Defuddle in the page means loading and running about 0.6 MB of JavaScript on every click. On long pages the
  tab hangs while it computes.
- A program on the computer has to start for writing the file anyway, so it can read the page too.
- With the program there is no WebAssembly: the page has to go to the program anyway, and the program can stop a
  page that takes too long.
- The price: the rules are ported by hand, and changes in Defuddle do not arrive by themselves.
  `tools/port.json` records which file of Defuddle is in which part of knips, and `test/port.test.js` fails
  after an update until the changes are carried over.

The host program has no network access: `host/package.blood` grants it files, environment, standard input and
output, the clock, several threads, and one call of the system that ends the program after 20 seconds.

## Why WebAssembly in the store version

There is no program that could read the page. An early experiment loaded the WebAssembly in the page on every click,
which took 87 ms for 900 KB. Now the background script loads it, and it stays compiled while that script lives.
Compiling the 2.1 MB takes about 15 ms. Chromium ends the script after 30 quiet seconds. It is loaded with
`WebAssembly.compileStreaming`, because only then Chromium keeps the optimised code for the next start. A whole click,
with Obsidian, is 1.2 times (short page) to 11 times (5 MB) as fast as with Defuddle in the page, see
[BENCHMARKS.md](BENCHMARKS.md#what-the-program-in-blood-brings).

- `host/browser.blood` is the entry, `tools/reader.sh` builds it, `extension/reader.js` calls it. Everything else is the
  code of the program.
- Each page gets a new instance, so a page that breaks it does not harm the next one.
- It refuses the same pages as the program. If it fails for any other reason, `clip.js` does the page.
- A page can be made to keep it busy. In Firefox and in the preview it runs in a worker, which is stopped after 10 seconds.
  Then `clip.js` does the page. The background script of Chromium has no workers; there Chromium itself ended the script
  after less than a minute.
- The store package grows by 2.1 MB unpacked.
- Chromium optimises the reader while it works, but keeps that code only if a page or script of the extension lives some two seconds longer.
  Whoever saves quickly would never get there, so `warm` in `extension/reader.js` reads a made-up article after each installation and update.

The preview puts the first 10,000 characters of a note into its text field and the rest one frame later, because laying out a long note can take
the browser as long as knips needs to read the page.

## How the reader stays fast

The rules of Defuddle ask the same questions about every block of a page. The answers are the same as there, but most
come from one walk:

- `Index` in `host/dom.blood` lists the elements for each tag, attribute, class and id. Questions about a long page look there instead of walking the
  whole tree. An element that is moved is marked, because its number no longer tells its place.
- `Dom.weigh` counts words, links and so on for all blocks at once, and has the text of each as a part of one text.
- `Rx.test_part` looks for dates and authors in the parts of that text and remembers each result for the blocks inside.
  Only where the pattern reached the end of a block it has to run again.
- `Dom.seen` knows every tag, attribute, class and id the page ever had. A search for something else ends at once.
- `Rx.start` looks at two bytes before a pattern runs.
- In the version from a store the HTML goes to `reader.wasm` as plain text beside a small JSON, and the Markdown comes back
  the same way. Inside the JSON every quote and line break would be escaped on one side and unescaped on the other.

## Save directly

The settings call this “In a folder”.

In browsers based on Chromium the version from a store can write the note itself. The user picks a folder in the settings,
and the browser gives knips a handle for it, which is kept in IndexedDB, the only storage that can hold one.

- A lasting access exists only with the answer "Allow on every visit". Chromium offers it when a folder from storage is
  asked for again after the last page of the extension was closed, and only while no script of the extension holds the
  folder. A back button that could lead to the page counts as open. So after the choice `background.js` replaces the
  tab with a new one, without reading the folder. This was tried with Chromium 159.
- Without access or folder knips does not fall back to Obsidian. Who saves directly may not have it, and the browser would
  not tell. The badge shows the reason and the settings open.
- The background script writes. A page for that (an offscreen document) is not needed.
- Undo deletes, because a browser has no trash. It only does so if size and time of the file are still the same.
  The browser stops the background script after 30 idle seconds, so these, and the handle of the folder, are kept in
  IndexedDB for the last save. Undo is an entry in the menu of the icon and no second click, because nobody expects a
  click on the button that saves to delete.
- Chromium refuses more names than Obsidian: format characters, a `~` at the start or end, names that Windows reserves.
  `safeName` was tried with 37,000 names against Chromium.
- For a moment there is a second file with the ending `.crswap` beside the note. Chromium writes there first.

## Save many links

`extension/import.js` opens each page in a background tab and saves it as a click would. Loading the pages without a tab
would miss everything that scripts add, and the sign-ins.

- Three tabs at a time, one of each website, a second between two pages of a website. After three failures in a row, or
  if the website asks for a break, the rest of it is left out. Only failures that speak for a website that is down or
  blocks count, not files or missing pages.
- A page counts as loaded when its text stays the same. After 30 seconds knips takes what is there, after 90 the tab is
  closed.
- The queue is only in the page. A second run skips what is already there, so nothing has to be stored.
- With the program the notes take the same way as after a click. The version from a store writes them itself into a folder
  that the user picks, because Obsidian would come to the front for each `obsidian://` address.
- In the version from a store `clip.js` reads these pages, not `reader.wasm`. That is slower, but it runs in the tab, which
  can be closed. The WebAssembly would run in the import page, and a page made to keep it busy would stop everything.
- The access to all websites is the same for the whole extension, so only one import runs at a time, under a lock.

## Measurements

[BENCHMARKS.md](BENCHMARKS.md) compares knips with the Obsidian Web Clipper. It has the current numbers. The older ones below were measured on the development machine (Intel i7-7700, Linux) in a test Chromium, a separate
browser started by the test scripts. The versions of Chromium were not recorded for them.

### knips and the Obsidian Web Clipper

2026-12-29, knips 1.7.0, Web Clipper 1.8.6. First click on a freshly loaded page, median of three, in
milliseconds. For knips the file is saved by then. For the Web Clipper it is only the time until its window is
ready; the second click and Obsidian come on top. knips had no window here, and the icon of the Web Clipper was probably not pinned, which costs it a
quarter of a second. [Window against window](BENCHMARKS.md#window-against-window) is the fairer comparison.

| Page | knips 1.7.0 | Web Clipper 1.8.6 |
|---|---|---|
| Short blog article (danluu) | 31 | 684 |
| heise, list of articles | 41 | 484 |
| Long blog article (Lilian Weng) | 43 | 568 |
| MDN Closures | 52 | 587 |
| Wikipedia Quicksort (German) | 54 | 582 |
| GitHub README | 60 | 582 |
| Wikipedia World War II (English) | 339 | 1955 |

### Fast way against slow way

Click to saved file in milliseconds, "before" is the slow way.

2026-12-28, knips 1.3.0, while other programs kept the computer busy. Median of five clicks, "before" of
three.

| Page | first click | before | median click | before |
|---|---|---|---|---|
| Lilian Weng, long blog article | 36 | 266 | 35 | 116 |
| Wikipedia Quicksort (German) | 46 | 284 | 41 | 142 |
| MDN Closures | 49 | 274 | 42 | 158 |
| react.dev Thinking in React | 58 | 328 | 51 | 199 |
| Wikipedia Berlin (English) | 340 | 1186 | 286 | 1186 |
| Wikipedia Fourier transform | 370 | 3588 | 314 | 3588 |
| Wikipedia World War II | 395 | 1435 | 359 | 1261 |

2026-12-28, knips 1.4.0, live pages, best value of three runs with nine clicks each.

| Page | first click | before | median click | before |
|---|---|---|---|---|
| LWN | 16 | 107 | 12 | 27 |
| Mastodon | 38 | 146 | 28 | 60 |
| Substack | 48 | 160 | 27 | 68 |
| Hacker News with comments | 51 | 161 | 33 | 55 |
| GitHub issue | 71 | 114 | 46 | 40 |
| Wikipedia Blood (English) | 78 | 500 | 67 | 339 |
| Discourse forum | 81 | 101 | 72 | 31 |

A second click on the same large page with little text can be faster on the slow way (GitHub, Discourse),
because all of the page has to go to the host program first. If the host program refuses a page, the click
takes a little longer than the slow way alone: 6 and 16 ms in the median on two measured pages.

### Do the two ways give the same note?

2026-12-29, knips 1.7.0, with every place a template can use. No differences.

| Pages | same | left to Defuddle |
|---|---|---|
| 119 saved real pages | 119 | 0 |
| 63 saved pages with rules of their own | 61 | 2 |
| 250 test pages of Defuddle | 244 | 6 |
| 50 rebuilt pages in `test/pages` | 50 | 0 |

The saved real pages are not in the repository, because their texts belong to others. For Medium and LeetCode
the test browser only got a block page, and X and Reddit were not loaded live. These four are checked only
with the test pages of Defuddle and rebuilt pages.

### knips and the Web Clipper, same text?

With Defuddle 0.19.13 (date not recorded): on 26 real pages 22 notes of knips and of the Web Clipper were the
same to the letter, on 250 test pages of Defuddle 245. The differences were spaces in the title or
description, and one date. Since December 2026 X shows articles in the article view (`/article/`) differently;
Defuddle 0.19.13 finds neither title, author nor text there, knips does.

### Does WebAssembly give the same note?

2026-12-29, `tools/compare.mjs --reader`, same pages as above: 119, 61, 244 and 50 the same, 0, 2, 6 and 0 left to
Defuddle, no differences.

## How to compare both ways

Build first (see [CONTRIBUTING.md](../CONTRIBUTING.md)). Nothing is saved by these commands.

```sh
node tools/compare.mjs --strict test/pages   # the pages in the repository
node tools/compare.mjs --strict --reader test/pages  # the same with build/reader.wasm
node tools/compare.mjs https://example.org/  # real pages
node tools/compare.mjs --shake=1 test/pages  # pages changed at random first
```

Folders of saved pages work as well, for example the
[test fixtures of Defuddle](https://github.com/kepano/defuddle/tree/main/tests/fixtures). Run the comparison
after every new version of Defuddle.
