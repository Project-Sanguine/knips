# Settings and templates

This page is about the version with the program. The version from a store has the same [templates](#templates), and all
its settings are on its [settings page](../README.md#settings-of-the-extension-alone).

The setup page sets the folder, the name of new notes, their tags and the template for all websites. Everything is in
`~/.config/knips/config` and can also be changed there. A change counts from the next click. The setup page only changes
the lines of its own settings: comments and rules for single websites stay.

```
folder = ~/Notes/Clippings

[x.com]
tags = x

[cooking.example.com, github.com/anomalyco]
folder = ~/Notes/Collected
template = recipe
name = {{title}} ({{site}})
tags = food, later
```

| Setting | Meaning | Without it |
|---|---|---|
| `folder` | Where the notes go. The folder has to exist. | needed once at the top |
| `template` | Name of a file in `~/.config/knips/templates`, without `.md` | `default` |
| `name` | Name of the note | `{{title}}` |
| `tags` | Tags, separated by commas. At the top, nothing after the `=` means no tags. | `clippings` |

What stands at the top counts for all websites. Below it, rules start with the websites they are for, in
brackets. `[x.com]` also covers `mobile.x.com`, and `[github.com/anomalyco]` only what is below that address.
If several rules fit, all of them count and later ones win. Only tags add up. Lines that start with `#` are
comments. If something is wrong, the click saves nothing and the tooltip names the line.

## Templates

A template is a text file with places that knips fills in. `~/.config/knips/templates/default.md` holds the
usual format, the same as the default of the Obsidian Web Clipper. Change it on the setup page or in the file, or put more
files next to it for single websites. If you delete it, knips uses the built-in one. In the version from a store the template is in
the settings, and there is one for all websites. Its [rules for websites](../README.md#rules-for-websites) set only the folder and tags.

```
---
title: {{title}}
source: {{url}}
author: {{author|wikilink}}
saved: {{date|date:"DD.MM.YYYY"}}
tags: {{tags}}
---
# {{title}}

{{content}}
```

| Place | Meaning |
|---|---|
| `{{title}}`, `{{description}}`, `{{content}}` | title, short description and text of the page |
| `{{url}}`, `{{domain}}`, `{{site}}` | address, its domain without `www.`, and the name of the website |
| `{{author}}`, `{{tags}}` | lists |
| `{{published}}` | the day it was published, or the words of the page if they are no date |
| `{{date}}`, `{{time}}` | now |
| `{{image}}`, `{{language}}`, `{{words}}` | address of the main picture, language code, number of words |

| Filter | Example | Result |
|---|---|---|
| `date` | `{{published\|date:"D MMMM YYYY"}}` | 1 March 2026; also `YY`, `MMM`, `MM`, `M`, `DD` |
| `lower`, `upper`, `kebab` | `{{title\|kebab}}` | a-title-like-this |
| `replace` | `{{title\|replace:" - Wikipedia":""}}` | without that part |
| `wikilink` | `{{author\|wikilink}}` | `[[Ada Lovelace]]` |
| `first`, `join` | `{{author\|join:" & "}}` | from a list |

### Example for research

Put this into `~/.config/knips/templates/source.md` and write `template = source` in the settings, at the top or below
the websites it is for.

```
---
title: {{title}}
source: {{url}}
site: {{site}}
author: {{author|wikilink}}
published: {{published}}
accessed: {{date}} {{time}}
language: {{language}}
words: {{words}}
tags: {{tags}}
---
> "{{title}}", {{domain}}, read on {{date|date:"D MMMM YYYY"}}: {{url}}

{{content}}
```

Between the two `---` lines knips takes care of quotation marks, lists and empty values. A place or filter
that does not exist is an error, not an empty spot.

One property should hold the address, like `source: {{url}}`, under any name. By it knips finds the notes you already have.

Do not put places into code that a plugin runs, like a `dataviewjs` block. A page could bring its own code there. In a
Templater command `<% … %>` knips refuses them, except `{{date}}`, `{{time}}`, `{{words}}` and `{{tags}}`. With the program
it does so only if Templater runs in new notes.
