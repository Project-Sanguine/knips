# Settings and templates

The setup page sets the folder. All settings are in `~/.config/knips/config`. A change counts from the next
click.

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
| `tags` | Tags, separated by commas | `clippings` |

What stands at the top counts for all websites. Below it, rules start with the websites they are for, in
brackets. `[x.com]` also covers `mobile.x.com`, and `[github.com/anomalyco]` only what is below that address.
If several rules fit, all of them count and later ones win. Only tags add up. Lines that start with `#` are
comments. If something is wrong, the click saves nothing and the tooltip names the line.

## Templates

A template is a text file with places that knips fills in. `~/.config/knips/templates/default.md` holds the
usual format, the same as the default of the Obsidian Web Clipper. Change it there, or put more files next to
it for single websites. If you delete it, knips uses the built-in one.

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
