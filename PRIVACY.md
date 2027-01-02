# Privacy policy of knips

As of 2027-01-02, for knips 1.10.0.

knips saves web pages that you choose as notes on your own computer. The project runs no server,
collects no data and has no analytics, ads or accounts. Its developers receive nothing from your use of knips.

## What knips processes, all on your computer

- **The page**, only after you click the icon, press the shortcut, use the preview, choose an entry of knips in a menu or start
  "Save many links": its address, title,
  text and other content, and facts about how the browser shows it. For selected text, only the selection is
  saved. The version from a store hands the note to Obsidian on your computer: in the address that opens
  Obsidian, or, if the note is long or the system is not Linux, through the clipboard, which then holds the note.
  If you choose to save notes in a folder in its settings, the browser writes the note into your folder instead, and neither
  Obsidian nor the clipboard gets it, unless you choose "Open in Obsidian", "Copy to clipboard" or an entry that adds to a note.
  "Copy to clipboard" and "Download as file" give the note only to the clipboard or to the downloads of your browser.
  The version with the host program, a small program for Linux that you install yourself, hands the page to
  that program through the browser's native messaging, and it writes the note. The points about
  the program are only about that version.
- **"Save many links"**: the file or text with links that you give it. Your bookmarks themselves are never read or
  changed. When you click Start, the browser asks whether knips may access all websites. knips then opens the pages of
  the list in background tabs, with your sign-ins, as if you visited them, and gives the access back at the end, unless you save pictures too. The
  report is only saved if you click "Save report".
- **Pictures**, only if you tick "Save pictures too" in the settings of the version from a store: the pictures of each page you save in
  your folder. The browser asks for access to all websites for this, and knips keeps the access until you untick the box or let
  Obsidian save your notes.
- **Your notes folders**: to see whether you already have a note of a page, the host program reads the
  beginning of the `.md` files in the folders of your settings and below. In the version from a store only "Save many
  links" and a click on a YouTube playlist do this, in the folder that you chose for them. They also write the notes there. Any other
  click that saves in a folder reads no notes: it only looks whether the name of the new note is taken.
- **Your settings**: `~/.config/knips`. The setup page shows the folders of the vaults that Obsidian lists in
  its own settings file, so you can pick one.
- **Obsidian's Templater settings** of the vault you save to, to know whether text of a page has to be made
  harmless.
- **In the browser**: whether the preview is switched on, in the version from a store also the vault, folder, name,
  tags, template, rules for websites and the note to add to of its settings, whether it saves in a folder, and that folder, and whether it saves pictures. For Undo, the names of the notes you saved last,
  until the next ones. While a playlist or "Save many links" runs, how many videos are done and which tabs are open. If the
  preview hands a note to Obsidian, that note until you close the browser, in case Obsidian did not open. If it saves in your folder, until the note is there.

The host program has no access to the network.

## Network requests

Your browser has already loaded the page. Only "Save many links" loads pages itself: those of your list, from their
websites. With "Save pictures too", knips loads the pictures of a note from the servers that the page names, when it saves the note in
your folder, and sends them no cookies. On the websites below, the library that reads pages
([Defuddle](https://github.com/kepano/defuddle)) asks for more when you save, preview, copy or download a page. It can only do so on pages of
YouTube, Bilibili, the C2 wiki, Reddit and X, and it does not when you save selected text. As with every request, the receiving server sees your IP address and details of your
browser.

| When you save, preview, copy or download | Asked | What is sent | Your cookies of that site |
|---|---|---|---|
| a page on YouTube | YouTube | the video's number, to get the transcript and chapters | sent, on `www.youtube.com` |
| a YouTube playlist | YouTube | requests for the list, for the details, chapters and transcript of each video, and for its page if that is not enough | sent |
| a video on Bilibili | `api.bilibili.com` and the subtitle server Bilibili names | the video's numbers, to get details and subtitles | sent to `api.bilibili.com`, not to the subtitle server |
| a page of the C2 wiki (`wiki.c2.com`) | `c2.com` | the name of the page | not sent |
| a comments page on Reddit that shows no text | Reddit (`old.reddit.com` or the feed of the page) | the address of the page | sent only to the same address as the page |
| a post or article on X that cannot be read from the loaded page (never for the article view X uses since December 2026) | `api.fxtwitter.com`, then `publish.twitter.com` if that fails | the user name and number of the post, or its address | not sent |

`api.fxtwitter.com` is a service of others, not of X. Apart from the last row and the pictures, knips only asks the website you
are saving from, or the servers it uses.

Two things outside of knips: notes link to pictures on the web, so Obsidian or another editor may load them
when you open a note. The setup page has a link to the downloads of knips on GitHub.

## Sharing, keeping and deleting

knips does not sell or share data. Notes and settings stay on your computer until you delete them. Removing
knips leaves them in place. If you allow knips in incognito windows, pages saved there are written to disk like
all others.

## Chrome Web Store: limited use

The use of information received by knips complies with the Chrome Web Store User Data Policy, including the
Limited Use requirements. The data is used only to save your notes.

## Firefox data categories

`browsingActivity` (the address of the pages you save) and `websiteContent` (their content). Both go to
Obsidian, the host program or the folder you chose on your computer, or if you ask for it to the clipboard or the downloads of your browser, and on the websites in the table above to the servers named there.

## Questions

Open an issue at <https://github.com/Project-Sanguine/knips/issues>.
