# Folio file and syntax reference

The exact rules the app applies, with the reasons. The implementation is
canonical: `src/vault/parse.ts` (references, asset destinations),
`src/vault/names.ts` (file names), `src/vault/dates.ts` (journal days),
`src/vault/reminders.ts` (rules and task items), `src/vault/index.ts` (scan
scope, pins, resolution), `src/vault/trailing.ts` (page shape). This file tracks
them for use outside the repository.

## 1. Page scope

A file is a page when **all** of these hold:

- its path is under `pages/` or `journals/` (any depth),
- it ends in `.md` (any case),
- no path segment starts with `.`,
- if it is under `pages/`, its filename stem is **not** a real `YYYY-MM-DD` day.

Everything else is a vault file: listed under Assets when it is under `assets/`,
listed as a board when it is a `.excalidraw` under `boards/`, and otherwise
ignored by the app entirely. Root-level Markdown is not a page.

A `.md` under `journals/` whose name is not a date is still a page, of kind
`journal`; it just has no calendar cell.

### Names

- The title is the filename with the final `.md` removed — verbatim, not
  decoded, trimmed, or slugified.
- Lookups are case-insensitive; the first path in sorted order owns a name, and
  a later file with the same lowercased name is shadowed (still on disk, shown
  nowhere as that name).
- Reference targets are trimmed before lookup, so a name with leading or
  trailing whitespace can never be referenced.
- A name is only a file name the folder accepts when it is non-empty, holds no
  `< > : " / \ | ? *` or control character, and is not a Windows device name
  (`con`, `prn`, `aux`, `nul`, `com1`–`com9`, `lpt1`–`lpt9`, with or without an
  extension). A reference whose target is not a legal name is **not** a
  reference: the token stays literal text.
- A name containing `]` has no reference form at all.
- A leading `.` makes the file hidden, which also hides it from the app.

## 2. References

### Page forms

| Written | Names |
| --- | --- |
| `#word` | the page `word`; `word` is one run of letters, digits, `_`, `-` |
| `#[[Page name]]` | the page whose name is exactly `Page name` (any characters a name can hold) |

Board forms are the same two with a `!`: `#!word`, `#![[Board name]]`.

### Lexical details

- The `#` must not follow a word character: `word#tag` is a URL fragment, not a
  reference.
- A word-form token ends before `/` or another word character, so `#tag/word`
  names nothing (the `/` guard keeps other tools' namespaces out). Punctuation
  after the name is not part of it: `#tag.` names the page `tag`.
- The editor escapes brackets when it serializes, so a reference may sit on disk
  as `#\[[Page name]]`. Both spellings tokenize identically; write the
  unescaped form.
- Repeated references to the same name collapse to the first occurrence for the
  links pane and backlinks; the editor still badges every occurrence.
- The editor skips code: a reference inside an inline code span, a fenced block,
  or a link destination gets no badge. The **index does not** — it scans raw
  text — so such a token still counts as a reference and feeds backlinks. To
  show reference syntax without linking to it, write it so the token cannot
  form: `#` separated from the name, or an escaped bracket.
- A page does not backlink itself. Self-references stay in the outgoing list.
- Case is preserved for display and ignored for lookup.

### What a reference resolves to

- A real calendar day in zero-padded `YYYY-MM-DD` form → `journals/<day>.md`,
  whether or not the file exists.
- Any other name → the page whose lowercased title equals it, if one exists.
- Otherwise the reference is dangling but valid: it materializes at
  `pages/<name>.md` on first open-and-save, and its backlinks collect until
  then.

A name that is date-shaped but not a real day (`2026-13-45`, `2026-9-6`,
`09-16-2026`) is an ordinary page name.

## 3. Page file shape

### The terminal empty line

Folio normalizes every page and journal it writes:

```
strip the trailing run of whitespace-only lines, then append one empty line
```

So `"# Notes\n\nbody"` and `"# Notes\n\nbody\n\n\n\n"` both become
`"# Notes\n\nbody\n\n"`, and a page of nothing becomes `"\n"`. An empty file is
readable but is not the shape a save produces.

Line endings are `\n`. UTF-8, no BOM.

### Structure

Pages are heading-structured documents (ADR-0027): `#` levels carry the shape,
and lists are enumerations. The app derives the Contents panel from ATX
headings — `#` through `######` followed by whitespace or end of line, at the
start of a top-level block, so a `#` inside a fenced block or on a continuation
line is not a heading. Inline Markdown in a heading is reduced to its plain
text for Contents.

There is no frontmatter, no `key:: value` property, no block id, no block
reference, no macro, and no embed. Lines shaped like those are body text.

### Task items

A GFM task marker renders as a checkbox when it is a list item's first content
and is followed by whitespace:

```
^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\]\s+)(.*)$
```

Only `[ ]`, `[x]`, and `[X]` count. The marker is never revealed as source, and
ticking writes the opposite marker in place. Nothing indexes tasks.

### Blocks, images, links

- Fenced blocks (` ``` ` or `~~~`) with an info string; a `mermaid` info string
  draws a diagram, and nothing in the file changes when it does.
- A top-level `---` line is a thematic break in the page and a slide break in a
  presentation. Inside a fence or a nested block it is neither. Leave a blank
  line before it: text on the line above makes it a setext heading underline
  instead, which is not a break and starts no slide.
- GFM tables render.
- An inline image `![alt](destination)` and an inline link `[label](destination)`
  are read per line; the destination of a vault link is a path relative to the
  vault root. Angle brackets around it and a trailing quoted title are Markdown
  syntax, not part of the path. Percent escapes are decoded when they decode, and
  the literal path is kept when they do not, so `assets/100% done.pdf` still
  resolves. A destination carrying a scheme (`https:`, `data:`, …), starting at
  `/`, starting with `#`, or climbing out of the root (`../`) names no file in
  the vault: a vault path is read from the root, so `assets/x.png` is the only
  form that resolves.
- The index keeps only destinations that name a file the folder holds and that
  are not pages; those are the page's Links rows.

## 4. `.folio/` — app-owned state

The directory is dot-named, so it never appears as a page or a search hit. It
holds plain text only (ADR-0015). Write nothing here by hand except `pins.md` and
`reminders.md`.

### `pins.md`

```markdown
# Pinned pages - order is pin order, most recent first

- pages/todo.md
- pages/Reading Log.md
```

Blank lines, `#` comment lines, and lines that are not page paths are ignored; a
leading `-` is stripped. Line order **is** pin order, most recent first. A pin
naming a page the folder no longer has renders nowhere and stays in the file.

### `reminders.md`

```markdown
# Reminders - order is reminder order

- yearly 2026-04-12 #[[Ana birthday]]
```

One rule per line: `- <recurrence> <anchor> <page reference>`. The leading list
marker is optional. `recurrence` is one of `once`, `daily`, `weekly`, `monthly`,
`yearly`; `anchor` is a real `YYYY-MM-DD` day; the reference is an ordinary page
reference and the app always writes the bracketed form. A line that is blank, a
`#` comment, or malformed (unknown recurrence, impossible day, no page
reference) is ignored, not repaired.

Matching, for a day on or after the anchor:

| Recurrence | Due when |
| --- | --- |
| `once` | the day is the anchor; if missed, carried into today until a journal day on or after the anchor references the page |
| `daily` | every day |
| `weekly` | same weekday as the anchor |
| `monthly` | same day-of-month as the anchor |
| `yearly` | same month and day as the anchor |

A period that cannot hold the anchor day is skipped, never moved. Opening a due
journal day writes one `#[[Page]]` line at the end of that day's note; the
occurrence is otherwise derived and stored nowhere. A page is meant to have one
rule: the app replaces the existing one for that page, so a hand-written
duplicate is a mistake even though both parse.

### `logs/`, `imports.md`

Session traces, one file per app session, pruned after seven days; and the
Logseq import ledger. Both are written by their owners only. Deleting
`imports.md` makes a folder importable again; deleting a trace does nothing
else.

## 5. Boards

`boards/<Name>.excalidraw`, a JSON Excalidraw scene:

```json
{
  "type": "excalidraw",
  "version": 2,
  "source": "https://excalidraw.com",
  "elements": [],
  "appState": { "gridSize": null, "viewBackgroundColor": "#ffffff" },
  "files": {}
}
```

- Board name = the filename without `.excalidraw`, case-insensitive,
  first-by-path wins.
- A `.excalidraw` elsewhere is an ordinary vault file: it opens, but is not
  listed as a board and cannot be reached as `#!Name`.
- Boards resolve in their own namespace, never colliding with page names, and
  only a `#!` token feeds a board's "Referenced by" list.
- Scribbles are not something to write by hand: element geometry, seeds,
  version counters, and grouping are editor state.

## 6. Refresh and concurrency

- The index diffs by modification time and lists the folder on open and on
  refresh (tab focus, reopening the folder). A file dropped in by hand appears;
  a file deleted outside the app drops out, and pins/backlinks that named it go
  inert.
- A save from the app rewrites the whole page text. If a page is open in the
  browser and you write its file, the app's next autosave wins; the status bar
  warns the user with "Edited elsewhere" and offers to take the file's text back.
- The app itself never deletes or renames files.
