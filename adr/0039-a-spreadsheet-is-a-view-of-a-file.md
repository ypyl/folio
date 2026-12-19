# ADR-0039: A spreadsheet is a view of a vault file, never a saved copy

- Status: Accepted
- Date: 2026-12-19

## Context

The vault already holds `.xlsx` and `.xls` files as files, not pages
(ADR-0022): the index lists them among the Files, a page can link them by path
(ADR-0021), and activating one hands its bytes to the browser or the operating
system. The app cannot show a workbook without leaving Folio, though the
`opencell` package reads Excel workbooks entirely in the tab with no backend and
no upload.

The obvious reach is to make a spreadsheet an editable document: a page-like
buffer, a save command, a copied sidecar, or an in-memory database of edits. Each
breaks the rule that the Markdown and vault files are the database (ADR-0001,
ADR-0009): a workbook the app cannot faithfully write back would become either
the one document Folio edits without saving, or a second source of truth beside
its file. `opencell` exports a viewer, no writer, and its in-memory edits are
deliberately disposable.

## Decision

**A spreadsheet stays a vault file. Opening it in Folio shows a read-only view of
its bytes in the main pane; the app never writes the file and offers no save.**

- The extension decides the view, as it does for a board: a `.xlsx` or `.xls`
  path anywhere in the vault opens the sheet view in the main pane when the
  feature is enabled. It becomes the open item, the Files row is marked active,
  and the session trail records it so Back and Forward return to it.
- Bytes are read once through the `VaultStorage` binary seam and handed to the
  viewer as a `File`. A failed read opens nothing and leaves the app as it was.
- The viewer and its bundled dependencies load in their own lazy chunk only when
  a spreadsheet first opens, shared d3/es-toolkit modules with the diagram
  engine live in a neutral lazy chunk so neither engine fetches the other, and
  the chunks stay out of the offline precache like the board editor and the
  diagram engine.
- The viewer's stylesheet carries Mantine's global reset. Folio supplies its own
  Mantine provider scoped to the sheet host with Kami's palette and forces the
  light scheme, and a follow-up stylesheet restores the app's `html`/`body`
  rules so the rest of the app looks the same after a sheet has opened.
- Cell edits the viewer accepts live in memory only and disappear when the sheet
  closes. A file the viewer cannot parse still opens and reports its own notice.
- The capability ships behind the experimental gate: the `VITE_SHEETS` build
  flag, off in shipped builds, or the folder rail's prerelease switch.
  Promotion to every build is its own release change that removes the flag and
  the switch.

## Consequences

- Spreadsheet rows join boards and pages as openable main-pane items, so the
  `files`, `navigation`, and `search` rules carve out spreadsheet targets while
  every other file keeps the window/download behavior of ADR-0021.
- A spreadsheet is not a page: no page index entry, no search content from its
  cells, no backlinks, no favorite, and no editor content. Search still finds it
  by file name like any other asset.
- Nothing can save an edit from the app. A workbook's formulas, formatting, and
  stored values are shown as the file holds them, and reopening the sheet shows
  the file's bytes; a save feature would require its own writer design and a new
  decision.
- The sheet view needs a network fetch (or the browser cache) the first time it
  opens; it is absent from the offline install by design, the same trade-off as
  the board editor and the diagram engine.
- The palette mapping covers the viewer's chrome and its selection/editor
  accents; the workbook's own cell styles and the library's internal layout stay
  as the file and library define them. A future library upgrade that changes its
  bundled reset or inline chrome is caught by the palette/body-style checks.
