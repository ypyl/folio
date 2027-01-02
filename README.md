# Folio

A lightweight, local-first alternative to Logseq. Your Markdown folder is the database; the app is just a UI and index over it.

Live build: <https://ypyl.github.io/folio/>.

## Screenshots

![Folio at desktop width: the journal and files on the left, a page open in the middle, and its contents on the right](docs/screenshot-desktop.png)

On a phone the same vault uses three views — **Notes**, **Page**, and
**Details** — behind a bottom navigation bar.

<p align="center">
  <img src="public/screenshot-notes.png" width="280" alt="Folio on a phone: the Notes view, with the journal calendar and the page list">
  <img src="public/screenshot-page.png" width="280" alt="Folio on a phone: the Page view, with a page open and the bottom navigation bar">
</p>

## Try the demo

Open the live build and choose **Open the guided demo**. It is a virtual vault
seeded with pages, journal days, a board, a workbook among its assets, pins, and
reminder rules, so every feature works without opening a folder or granting a
permission. It works in any browser, not only Chromium.

The demo's **Welcome** page is a table of contents. Each guide page explains one
feature and demonstrates it with the demo's own content: references, backlinks
and forwardlinks, Contents, journal, reminders, boards, assets, search, editing
and tasks, presentation, diagrams, and spreadsheets. Edit anything. The changes
last for the session; closing the demo or reloading the tab starts it fresh and
writes nothing to your disk (ADR-0034).

Opening your own folder needs a Chromium browser (Chrome, Edge, Brave) because it
uses the File System Access API. Every push to `master` builds with
`GITHUB_PAGES=1` (base `/folio/`) and deploys to GitHub Pages via
`.github/workflows/deploy.yml`. Run `npm run dev` locally for the root base.

## Features

- Open one or more local Markdown folders (vaults) directly from the browser; the folder is the database
- Markdown editing with a live preview: images, tables, references, and GFM task checkboxes render inline while the text stays the source; auto-save and syntax-highlighted code blocks
- Page references (`#word`, `#[[Page]]`) with backlinks and forwardlinks, plus inline completion for references and link destinations
- Daily journal pages with a calendar
- Whiteboards: `.excalidraw` boards under `boards/`, referenced with `#!` tokens and edited in the pane
- Assets: drag, drop, or paste files into a page; browse them in the sidebar and open them from a page
- Spreadsheets: open a vault's `.xlsx` and `.xls` workbooks in the main pane with `@ypyl/opencell` instead of downloading them — read-only, with no editing or saving (see [Spreadsheets](#spreadsheets))
- HTML files: open a vault's `.html` and `.htm` files in the main pane with `@ypyl/openhtml` instead of downloading them — read-only, script-free and network-free, behind the experimental switch (see [HTML files](#html-files))
- Full-text search over pages and journals, and by name over assets and boards, with operators that lead with the kind or field you name (see [Searching](#searching))
- Favorites, back/forward history, and a status bar: Back and Forward return to a page at the place you left it in it, the open page's name in the bar reveals its row in Files, creating the page first when it has no file yet, and a journal day's name shows and focuses that day in the calendar; the version at the bar's trailing edge opens a list of what the running build changed (see [Changelog](#changelog))
- An elsewhere-edit warning: when another tab or tool changes the page you are editing, the status bar reads "Edited elsewhere" instead of "Unsaved changes", and activating the label takes the file's text back; keep typing and your own save wins, clearing the warning
- Diagrams: a fenced `mermaid` block draws in the page and on a slide, with its source back at the caret; the engine loads only when a diagram is shown (see [Diagrams](#diagrams))
- Presentations: turn a page into a keyboard-driven slide deck from its row menu, with `---` separating slides
- Reminders: set from the Journal calendar's day menu, scheduled by a rule (`once`, `daily`, `weekly`, `monthly`, `yearly`) in `.folio/reminders.md`, and written into the day's note when it comes (see [Reminders](#reminders))
- A guided demo vault with a table of contents and a worked example of every feature, in any browser (ADR-0034)
- A guided tour of the shell, taken from the guided demo's rail
- Feedback from inside the app: the speech bubble at the rail's bottom opens the project's issue tracker, where a bug report or a feature request form asks for the facts a fix needs; inside the demo that slot holds the tour instead (see [Feedback](#feedback))
- An optional session trace for troubleshooting: one plain-text log per session under `.folio/logs/`, kept for seven days, recording what the app wrote and what failed (see [Diagnostics](#diagnostics))
- Collapsible side panes; a PWA that installs and works offline

## Searching

Open the spotlight with `Ctrl/Cmd+P`, `Ctrl/Cmd+K`, or the folder rail's search
icon. The query splits into terms and every term must match; a term of three or
more characters matches literally or fuzzily, a shorter one matches a whole word
only.

Five operators reorder the results. Type one as a token anywhere in the query
(text after the colon is an ordinary term) and the dropdown and the full results
view lead with what it names:

| Operator | Leads with |
| --- | --- |
| `page:` | matching pages |
| `journal:` | matching journal days |
| `board:` | matching boards |
| `assets:` | matching files |
| `title:` | matches in a title or name, under a **Names** heading, ahead of content matches |

An operator reorders, it never hides a result, and the first operator in a query
wins. With an empty query the spotlight lists the five operators to choose from.

## Reminders

A reminder is a page you reference from a journal day. Set one from the Journal
calendar: open the page you want to be reminded about, right-click any day, and
choose a recurrence. The menu offers `Once, on this day`, `Every day`,
`Every week`, `Every month`, and `Every year`. `Once, on this day` is unavailable
for a day that has already passed, since it could never fire; the recurrences
stay available, because they match from their anchor onward. A page has one
reminder: choosing another for a page that already has one asks first, then
replaces it. To clear a page's reminder, right-click its row in the Files
listing: `Remove reminder` sits between `Favorite` and `Present`, with the
schedule it deletes beneath it as a small gray line (`every day from October 6,
2026`).

The rule lives in `.folio/reminders.md`:

```markdown
# Reminders - order is reminder order

- yearly 2026-04-12 #[[Ana birthday]]
- monthly 2026-10-01 #[[Pay rent]]
- daily 2026-10-16 #[[Take pills]]
```

When you open a journal day that a rule matches, the app writes one reference
line into that day's note. The line is the occurrence and the record, and the
page's backlinks become the history of every day it was referenced. Removing a
reminder deletes only its rule: the page and the written lines stay.

A month or year that does not hold the anchor day (the 31st in a short month,
February 29 in a common year) fires nothing rather than moving to another day.
The badge on the installed app's icon counts the open day's reminders. A reminder
only surfaces while the app is open: there is no server to wake a closed tab.

The line is appended at the end of the day's note and the app leaves your caret
and scroll position alone, so opening a long note still reads from where you left
it. A page that holds a rule carries a small bell in the Files listing, in the
same badge slot the board and file rows use for their kind letters.

## Diagrams

A fenced code block whose info string is `mermaid` draws as a diagram in the
page, and on a slide when the page is presented:

````markdown
```mermaid
flowchart TD
  A[Open vault] --> B[Index]
  B --> C[Draw]
```
````

Put the caret in the block and its source comes back to edit; move the caret out
and the drawing returns. A page that opens on a diagram shows it without a
press, and scrolling past one costs nothing until it is on screen.

The drawing is a render of text the page already holds: no file, no board, no
index entry, and the Markdown is never rewritten. A diagram the engine refuses
keeps its source under one quiet line saying it could not be drawn, so a bad
diagram is text rather than a broken box. The engine is fetched the first time a
diagram is drawn, never at startup, and a vault with no diagram never downloads
it.

## Spreadsheets

An Excel workbook in the vault — `.xlsx` or `.xls`, usually under `assets/` — can
be opened in the main pane instead of downloaded, in every build.

Activate a workbook from the Files listing, a page's Links list, an ordinary
Markdown link in a page, a search result, or Back/Forward. The sheet view becomes
the open item like a board: its file row is marked active, and Back returns to
the page you came from. The viewer is `@ypyl/opencell`; it loads only when a
spreadsheet first opens and is not part of the offline install.

The sheet view is read-only: it reads the file's bytes once, never writes the
workbook or any page, and typing into a cell changes nothing. A workbook with
formulas shows the values the file stored, and a malformed or encrypted workbook
reports its problem in the viewer's own notice. The viewer's chrome uses Folio's
palette, and its bundled base stylesheet is isolated so the rest of the app keeps
its parchment surface and font after a sheet opens. The file is never uploaded:
the workbook is read in the tab.

## HTML files

An HTML file in the vault — `.html` or `.htm`, usually under `assets/` — can be
opened in the main pane instead of downloaded, behind the experimental switch:
turn on **Prerelease features** on the folder rail, or build with
`VITE_HTML=1`.

Activate an HTML file from the Files listing, a page's Links list, an ordinary
Markdown link in a page, a search result, or Back/Forward. The HTML view becomes
the open item like a board: its file row is marked active, and Back returns to
the page you came from. The viewer is `@ypyl/openhtml`; it loads only when an
HTML file first opens and is not part of the offline install.

The HTML view is read-only and inert: it reads the file's bytes once, never
writes the file or any page, and runs no script. Scripts, forms, embedded
frames, and base addresses are removed; remote images, stylesheets, and fonts
never load; relative vault images are not resolved; and embedded `data:` images
show. Links open outside the app. The viewer's own neutral light chrome stays
as the package draws it. The file is never uploaded: the HTML is rendered in
the tab.

## Changelog

The version at the status bar's trailing edge is the app's changelog: activate it
and a panel opens above the bar listing what the running build changed, newest
first, each entry with the day it landed. Nothing else is behind it — no link,
no setting, no stored state, and no network request.

The list ships inside the bundle. [CHANGELOG.md](CHANGELOG.md) is generated from
the commit history by `npm run changelog`, which keeps `feat:` and `fix:`
subjects and nothing else, so an entry exists exactly when a user-facing change
landed and never has to be written twice.

## Diagnostics

Folio keeps a trace of what it did, one plain-text file per session, under
`.folio/logs/` in every folder it works on. Opening a folder starts a session and
the folder gets a file named for the time it started. There is nothing to turn
on: the folder being open is the whole switch, and the guided demo writes
nothing because it has no folder behind it.

A trace records the session's start (app version, folder, browser), each scan and
refresh of the folder, the pages a refresh saw added, changed, or removed with
their sizes before and after, the pages opened, every write with its size and
outcome, every failed read or write with the error, flushes, and uncaught errors.
It does not record your text: paths, sizes, and timings only, so the file is safe
to attach to a bug report.

That is the file to read when a note looks wrong. A `write` line says the app
saved it; a `page-changed` line with `before` and `after` sizes says something
else did; a `write-failed` line names the error.

Files older than seven days are removed when a session starts, and that is the
only thing Folio ever deletes. A file in `.folio/logs/` that Folio did not write
is left alone.

## Cleaning up the vault

Folio never deletes your files. It edits them, so clearing a page in the app can leave an
empty file behind, but the file itself stays in the folder. The one exception is
its own session traces, removed seven days after they were written (see
[Diagnostics](#diagnostics)). Everything else, deleting, renaming, moving, or
emptying folders, is yours to do in your file manager.

What a vault holds:

| Path | Holds |
| --- | --- |
| `pages/` | one `.md` file per page, optionally in subfolders |
| `journals/` | one `.md` file per day, named `YYYY-MM-DD.md` |
| `assets/` | dropped, pasted, and imported files, whatever the extension |
| `boards/` | `.excalidraw` whiteboards, referenced by `#!` tokens |
| `.folio/` | the app's own bookkeeping: `pins.md` (pinned pages), `reminders.md` (reminder rules), `imports.md` (the Logseq import ledger), and `logs/` (session traces, seven days) |
| anything else | ignored by Folio; a Markdown file is a page only under `pages/` or `journals/` |

So cleanup is plain file deletion:

- **Page or journal day**: delete its `.md` file. References to it stop resolving and
  backlinks to it go with it; nothing else is touched.
- **Attachment**: delete the file from `assets/`. It leaves the Assets listing and any
  page that named it.
- **Whiteboard**: delete the `.excalidraw` file from `boards/`. The `#!` token stays in the
  referring page and simply stops resolving.
- **Pins**: delete `.folio/pins.md`.
- **Reminders**: delete `.folio/reminders.md`. The pages and the journal lines that
  reference them stay; only the schedule goes.
- **Logseq import ledger**: delete `.folio/imports.md` to make a folder importable again;
  the next run then writes those files once more, appending to what a previous run left.
- **Session traces**: delete `.folio/logs/` whenever you like. The next session starts a
  fresh file, and the old ones were going to be pruned after seven days anyway.

Folio picks deletions up when it rescans: switching back to its tab, or reopening the
folder, re-lists the vault, so a file you deleted drops out of the index and one you
dropped in by hand appears.

## Feedback

Folio sends nothing home: no telemetry, no crash reporting, no account. Reports
travel the other way. The speech bubble at the bottom of the folder rail opens
the project's [new-issue page](https://github.com/ypyl/folio/issues/new/choose)
in a new tab, and the brand screen's footer links the same project. The rail's
bottom slot belongs to the guided demo's tour while the demo is open, so close
the demo to send feedback from there.

Two forms are offered, a bug report and a feature request, and blank issues are
turned off so a report arrives with the facts a fix needs. A bug report asks what
happened, the steps that show it, the browser and operating system, and the Folio
version from the status bar's badge; a feature request asks what you are trying to
do and what the app should do instead. Add the session trace from `.folio/logs/`
to a bug report when you have one: it records paths, sizes, and failures, never
your text (see [Diagnostics](#diagnostics)).

## Tech Stack

- React 19 + TypeScript, built with Vite 8
- File System Access API (Chromium-first: Chrome, Edge, Brave)
- [CodeMirror 6](https://codemirror.net/) for the page surface: the Markdown text, with inline images, tables, and references rendered as view-only decorations (ADR-0029)
- [Excalidraw](https://excalidraw.com/) for whiteboards
- [@ypyl/opencell](https://www.npmjs.com/package/@ypyl/opencell) for the spreadsheet viewer
- [@ypyl/openhtml](https://www.npmjs.com/package/@ypyl/openhtml) for the HTML viewer
- [Fuse.js](https://www.fusejs.io/) for search
- `vite-plugin-pwa` for offline and install
- Vitest for tests, oxlint/oxfmt for lint and format
- No backend and no application database

## Getting Started

```bash
npm install
npm run dev
```

## Documentation

- [DESIGN.md](DESIGN.md) — the design language
- [MIGRATION_LOGSEQ_FOLIO.md](MIGRATION_LOGSEQ_FOLIO.md) — the rules for copying a Logseq graph into a Folio vault
- [skills/folio-vault](skills/folio-vault/SKILL.md) — a skill that teaches a coding agent to work a vault folder with file tools: the layout, the reference forms, the file shape, and a read-only checker it can run before reporting back

## Migrating from Logseq

The app does not import a Logseq graph. A repository script does it once, from a
terminal:

```bash
npm install
npm run import:logseq -- /path/to/logseq-graph /path/to/folio-vault
```

The source is read only. The destination is created when it does not exist, and the
script translates the graph into Folio's Markdown rules and merges it in: new files are
written, a file the destination already holds is appended to, and an existing asset is
left alone. It prints what was written, merged, and skipped.

Importing several graphs into one vault is the intended use: run it once per graph and
their pages and journals combine. A hidden `.folio/imports.md` ledger records every
source file already imported, so running it again — including after a partial failure —
appends only what is new and never duplicates. The same folder twice is a no-op.

The rule set is documented in [MIGRATION_LOGSEQ_FOLIO.md](MIGRATION_LOGSEQ_FOLIO.md),
implemented in `src/vault/logseqImport.ts` and run by `scripts/import-logseq.ts`.

## License

MIT