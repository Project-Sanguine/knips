# Contributing

## What you need

Node 24.5 or newer, [Blood](https://github.com/anomalyco/blood) 0.0.30, clang 16 or newer, `wasm-ld` (part of LLVM), and
Chromium for the tests. Blood is early pre-alpha, so another version may not build knips.

## Build and test

```sh
npm install
npm run build   # src/ to extension/clip.js
npm test        # Blood tests, the host build, Node tests and the comparison of both ways
```

`./install.sh` builds the host program from this folder and registers it with your browsers. Then load the folder
`extension/` with **Load unpacked** on `chrome://extensions`.

`npm run store` builds the version for the stores into `build/store/chrome` and `build/store/firefox`. Load the folder once in
the same way; after a change run the command again and press the reload button of "knips (store test)" on
`chrome://extensions`. In Firefox it is `about:debugging`, "This Firefox", "Load Temporary Add-on", until the next restart.

`tools/release.sh` builds the release packages into `dist/` (it also needs `zip` and `objdump`).

`node tools/pictures.mjs` makes the pictures in `docs/images` again after a change to the looks. It needs ImageMagick and
the IBM Plex fonts, and for the pictures of the stores also `npm run store`, Firefox, Obsidian and Xvfb.
`node tools/pictures.mjs stores` makes only those.

Commit `extension/clip.js` together with a change in `src/`; a test checks that they match.

## The layout

- `extension/`: the extension. `page.js` sends the page to the host program, `clip.js` is the slow way.
  `reader.js` runs the page reader of the host program inside the browser, for the version in the stores.
  `import.js` is the page for many links, `links.js` finds the links in a file, `options.js` belongs to the version in
  the stores and `setup.js` to the one with the program. Both use `note.js` for name, tags and template.
  `pictures.js` puts the pictures of a note next to it.
- `src/`: the source of `clip.js`.
- `host/`: the host program in Blood. `knips.blood` answers the browser, `config.blood` reads the settings,
  `template.blood` fills templates, `vault.blood` finds earlier notes and takes notes back, `page.blood`
  rebuilds the page, `extract.blood` directs the work, `browser.blood` is the entry for `reader.wasm`.
- `tools/`: bundling, comparing, releasing, measuring, and generated tables (`node tools/mathml-tables.mjs`,
  `node tools/lists.mjs`).

[docs/DESIGN.md](docs/DESIGN.md) explains the two ways.

## Both ways must give the same note

The host program has to produce the same note as Defuddle. `reader.wasm` is the same code. Where it cannot, it says `Refuse`, and the browser
does the page. A different result without a refusal is a bug.

After an update of Defuddle `npm test` fails. `node tools/port.mjs` names the parts to adapt, and
`node tools/port.mjs --accept` records that they are done.

## Add a test page

If a page makes trouble, put a short version of it into `test/pages/`, as an `.html` file. Cut it down to what
shows the problem. Replace names, texts, post numbers and addresses with made-up ones, and do not copy text of
others. `npm test` demands the same note from both ways for every page there.

## Rules of the project

Everything in the repository is in English. New work of others needs a section in `THIRD-PARTY.txt`; a test
checks this for the packages in `clip.js`.
