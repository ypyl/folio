---
name: folio-vault
description: Read and write a Folio vault folder — the local Markdown folder Folio opens (pages/, journals/, assets/, boards/, .folio/) — directly on disk, following Folio's own rules for page names, references, journal days, tasks, reminders, pins, boards, assets, and file shape. Use whenever someone asks to add, change, find, tidy, or check notes in a Folio vault, or mentions Folio, a folder with pages/ and journals/, daily notes, backlinks, reminder rules, pins, whiteboards, or presenting a page as slides — even if they never say "vault". Also use before hand-writing any .md file into such a folder, so it reads back the way Folio expects.
---

# A Folio vault is just a folder

Folio is a UI and an index over an ordinary folder on disk. There is no app
database: editing notes means editing files, and a change the app can read is a
change the user sees. That freedom has a catch — the app silently ignores a file
that sits in the wrong place, and renders a reference it cannot parse as plain
text. The rules below are exactly what the app's own index applies; get them
right and anything you write opens correctly in Folio and in any Markdown editor.

Read `references/format.md` when you write more than a paragraph, when a rule
here is not explicit enough, or when the user reports that something "does not
show up". It has the exact grammars (references, task markers, asset links,
reminders, pins, boards) and the reasons behind them.

## The 20-second model

| Path | What it is |
| --- | --- |
| `pages/**/*.md` | one file per page; its **name is the filename stem**, verbatim |
| `journals/YYYY-MM-DD.md` | one file per calendar day; a real, zero-padded day |
| `assets/` | every non-page file: images, PDFs, dropped files |
| `boards/*.excalidraw` | whiteboards, referenced as `#!Name` |
| `.folio/` | app state: `pins.md`, `reminders.md`, `imports.md`, `logs/` |
| anywhere else | ignored by Folio — a `.md` is a page only under `pages/` or `journals/` |

A reference to a page that does not exist yet is valid; the page appears in
`pages/` the first time it is opened and saved. Backlinks, forwardlinks, search,
pins, and the calendar are all **derived** — they have no file of their own.
Change a reference and the backlink moves by itself.

## Five rules that break notes when broken

1. **Exactly two reference forms.** `#word` (letters, digits, `_`, `-`) and
   `#[[Page name]]`. A plain `[[Page]]` wikilink is not a reference — it renders
   as literal text, contributes no backlink, and opens nothing. Neither is
   `#tag/word`, and neither is `word#tag` (a URL fragment). There is no separate
   tag concept: `#word` *is* `#[[word]]`. A reference still counts when it sits
   in a code span or fence, even though the editor shows that as literal text,
   so do not use a reference-shaped example inside backticks unless you mean it.
2. **A real `YYYY-MM-DD` name is the journal day**, in both reference forms,
   whether or not the file exists. So a page may not be named like a date, and a
   date-named `.md` under `pages/` is invisible to the app (ADR-0019).
3. **A page's name is its filename stem**, case-insensitive on lookup, never
   decoded or slugified. `pages/Reading Log.md` is the page `Reading Log`. The
   first line's heading is prose, not the name — never rename a page by editing
   its heading, and never create a second file that differs only by case or
   folder: the extra one is shadowed, not merged.
4. **A page file ends with exactly one empty line, LF endings, UTF-8, no BOM.**
   The app writes every page this way, so a file without it is rewritten
   (harmlessly) on the next save, and one written this way is byte-identical to
   what the app would produce. Write `"body\n\n"`, never `"body"` or
   `"body\n\n\n"`.
5. **Markdown only.** No YAML frontmatter, no `key:: value` properties, no block
   ids or `((uuid))` block references, no macros, no embeds. Folio has no
   properties or block model (ADR-0009), so those lines show up as body text.

## Doing the common jobs

### Create or extend a page

Look the name up first, case-insensitively, anywhere under `pages/`:

```bash
find pages -iname '<name>.md'   # or: grep -ril '<name>' pages | head
```

If it exists, read and edit it. If not, create `pages/<Name>.md` with the name
exactly as the user said it (fix only characters a filename cannot hold, and say
what you changed). Then reference other pages with `#[[Name]]` so backlinks and
the Links pane work:

```markdown
# Pricing notes

Context for the Q3 review. Compare with #[[Pricing 2025]] and #[[Competitor list]].

## Open questions

* Does #Budget still hold the ceiling?
```

Keep the name and the heading separate: the name identifies the page, the
heading is what a reader sees. Leave a blank line before EOF — the last line of
the file is empty.

**Append** rather than rewrite: keep the existing body byte-for-byte, add one
blank line, then the new text, then the terminal empty line.

### Add a journal day or journal line

A day lives at `journals/2026-09-06.md` — real calendar day, zero-padded. Never
create `pages/2026-09-06.md`. The convention is a date heading first:

```markdown
# 2026-09-06

Standup moved to 10:00. Follow up with #[[Ana]] about the #[[Q3 report]].

- [ ] Send the revised deck
```

Append reminder lines and new notes at the **end** of the day's note; the app
does the same, and it leaves the user's caret and scroll alone.

### Write a task

A task is ordinary GFM inside a list item:

```markdown
- [ ] Call the bank about the transfer
- [x] File the invoice
```

The marker must be the item's first content and followed by a space (`- [x]no
space` is not a task). Ticking is a three-character edit to the file, nothing
more. There is no task index, so do not invent a task database, a status
property, or a `TODO`/`DONE` keyword — those are plain text in Folio.

### Set a reminder

One rule per line in `.folio/reminders.md`, keeping the header and the blank
line after it:

```markdown
# Reminders - order is reminder order

- monthly 2026-11-01 #[[salary invoice Acuity]]
- yearly 2026-04-12 #[[Ana birthday]]
```

`<recurrence> <anchor day> <page reference>`; recurrences are `once`, `daily`,
`weekly`, `monthly`, `yearly`, and the anchor is a real `YYYY-MM-DD` day. A page
has at most one rule — replace the old line instead of adding a second. The
occurrence itself is never stored: the app writes a `#[[Page]]` line into the
matching day's note when that day is opened. A periodic rule never moves a date
it cannot hit (the 31st in a short month fires nothing), and `once` fires on its
day or is carried forward until a journal day records it.

If you delete a page, also remove its rule here; the app will not.

### Pin a page

`.folio/pins.md`, header kept, one path per line, most recent first:

```markdown
# Pinned pages - order is pin order, most recent first

- pages/todo.md
- pages/Reading Log.md
```

Paths must be real page or journal paths (`pages/…md`, `journals/…md`) that
exist; anything else is ignored. Pinning a page without a file does nothing
until the file exists.

### Reference a board, or create one

Boards are `.excalidraw` files under `boards/`, named by their stem and written
in the app as `#!Name` or `#![[Many Words]]`. A page that references a board
shows it under "Referenced by". Do not hand-author a drawing: Excalidraw scenes
carry element geometry, seeds, and version counters, and a malformed one opens
broken. If you must create an empty board, write exactly:

```json
{"type":"excalidraw","version":2,"source":"https://excalidraw.com","elements":[],"appState":{"gridSize":null,"viewBackgroundColor":"#ffffff"},"files":{}}
```

If the user wants a diagram in a page, prefer a fenced `mermaid` block — it is a
render of text the page already holds, needs no file, and is never rewritten.

### Link an asset

Put files in `assets/` and link them with a **vault-root-relative** path, spaces
percent-encoded or the whole destination in angle brackets:

```markdown
![chart](assets/2026-09-chart.png)
[Q3 report](assets/Q3%20report.pdf)
[Q3 report](<assets/Q3 report.pdf>)
```

`../assets/...` and absolute paths name no file in the vault; a vault path is
read from the root. Never rename or move a file a page links to without
updating the link; the app never renames anything. Orphan assets are fine — the
Assets listing shows them on purpose.

### Present a page as slides

A page is already a deck: each top-level `---` line starts a new slide. Add
breaks with a blank line before each, or the line above turns them into a setext
heading underline. Write no file for the presentation, and keep `---` out of
code blocks and nested content, where it is not a slide break.

## Verify before you report back

Run the read-only checker from this skill's `scripts/` folder against the vault
root:

```bash
node scripts/check-vault.mjs "C:\path\to\vault"
```

It re-applies the index's rules: page and journal placement, date-named pages,
duplicate names, reference grammar, trailing blank line, CRLF/BOM, board JSON,
pins, reminder lines, and dead asset links. Exit code 1 means an error that will
make Folio ignore or misread a file — fix those. Warnings are usually worth
fixing too. `--all` also lists notes, including dangling references, which are
normal and valid: a reference to a page that does not exist is a promise, not a
mistake.

Then re-read what you wrote and check the things the script cannot see: the name
matches what the user asked for, the heading says what the page is, and the
references point at the pages you meant.

## Do not

- **Do not touch `.folio/logs/` or `.folio/imports.md`.** The first is the app's
  session trace, the second is the importer's ledger; both are app-owned.
- **Do not delete or rename a page to "fix" it.** The app never deletes, and a
  rename silently breaks every reference to the old name (they become dangling)
  plus any pin or reminder that names it. Delete only when asked, then say what
  stops resolving, and update pins and reminder rules.
- **Do not reformat a file** — no re-wrapping prose, no converting `-` to `*`,
  no reordering sections, no "fixing" tabs (valid Markdown even though the app
  writes two-space indents). Edit the smallest region that carries the change.
- **Do not create hidden files or folders** (anything starting with `.`) and do
  not put pages in `assets/` or outside `pages/`/`journals/`.
- **Do not write `.folio/` files other than `pins.md` and `reminders.md`.**

## When the app is open in a browser

The app rescans on tab focus and picks up outside edits, but an open page holds
the user's unsaved text, and its next autosave overwrites whatever you wrote to
that file. If the page you are changing is open, ask the user to switch to it
(or close it) after your write; the status bar's "Edited elsewhere" warning and
its reload action are the app's own answer to the same race.

## Using it outside this repository

Copy the `folio-vault` directory into a skills location your agent reads: a
user-level `~/.pi/agent/skills/`, or a vault's own `.pi/skills/` so the rules
travel with the notes. The skill needs only Node for the checker; everything
else is the rules above.
