# Security

## Report a problem

Please report security problems privately through GitHub: the **Security** tab of this repository, then
**Report a vulnerability**. Do not open a public issue for them.

## Threat model

- **The web page is hostile.** Everything that comes from a page, its text, title, address and properties, is
  treated as untrusted.
- **The extension is trusted.** The host program only accepts the extension named in its native messaging
  manifest, and does what that extension asks.
- Your computer, your settings and your templates are trusted.

## What the host program may write

- New `.md` files in the folders of your settings, and in folders below them that are named after a YouTube
  playlist or a folder of your bookmarks. While saving, a temporary file `.knips-*.tmp` lies next to the note.
- The trash of the desktop, when you undo a note. With the last note of a playlist or bookmark folder the folder is
  removed too, if knips made it and it is empty.
- Its own settings in `~/.config/knips`, through the setup page. There you can also have it create the last
  folder of the path you choose.

A note is never overwritten: if the name is taken, the new note gets a number.

## Save many links

- The list of links is hostile too. Only `http` and `https` addresses are opened. Addresses with a password, files, and
  addresses in your own network or on your computer are left out.
- A page can lead on to an address in your own network. The browser then loads it once, but knips does not save it. knips
  also cannot see if the name of a public website stands for an address in your own network.
- The access to all websites is asked for at the start and given back at the end, unless the option to save pictures needs it, also if the page of knips is closed. If
  it crashes, the background script gives the access back and closes the tabs the next time it starts.
- Nothing runs unless you click Start, and nothing goes on after a restart of the browser.
- In the version from a store knips writes into the folder you choose and nowhere else. Undo only deletes notes that
  have not changed since.

## Save pictures too

- This option of the version from a store is off at first. With it knips asks for the pictures that a page names, without your sign-ins, and
  leaves out addresses in your own network or on your computer.
- A picture can lead on to an address in your own network. The browser then asks for it once, but knips does not save it.

## Pages that take for ever

- The host program ends after 20 seconds.
- In the version from a store a page can be made to keep the button busy. In a test Chromium ended the script by itself
  within a minute, and the next click starts it again. In Firefox and in the preview knips stops reading after 10 seconds
  and lets the slower way do the page.

## Plugins that run text of notes

Some Obsidian plugins execute what stands in a note, and the text of a note comes from the web.

- **Templater:** if "Trigger Templater on new file creation" is on in the vault you save to, knips breaks `<%`
  in the text, so that commands on a page are not run. A template with a place like `{{title}}` inside a command `<% … %>`
  is refused then, because a title could end the command and start its own.
- **Dataview:** knips turns `dataviewjs` blocks, however they are fenced, into `js` blocks. In code that starts with `$=`,
  which Dataview can run too, it writes `${}=`. If you chose another sign for that in the settings of Dataview,
  knips does not know it. Queries in a line that start with `=` are not changed. They cannot run programs, but they can read your vault and put
  what they find into the address of a picture. If you do not need them, turn off "Enable inline queries" in the settings of Dataview.
- The version from a store does not know the settings of the vault, so it always breaks `<%`.
- Without the preview, in Chromium, a long note, or every note on Windows and Mac, goes to Obsidian through a copy that is made in the page. If you
  clicked that page just before, it can put its own text there, with commands for Templater. Saving from the preview or in a folder does not
  have this problem.
- Never put places into other code of a template that a plugin runs, like a `dataviewjs` block: a page could add its own code there.
- Other plugins that execute note text, and other settings of these two, are your own risk.
