# Proposal

## Why

Folio lists a vault's `.xlsx` and `.xls` files in the Files listing and links
them from pages, but activating one downloads it: the app has no way to look at
a workbook without leaving Folio for another program. The spreadsheet can be
read in the tab with `opencell`, a self-contained React viewer with no backend
and no file upload (ADR-0039).

## What Changes

- **A spreadsheet file opens in the main pane.** When the spreadsheet feature is
  enabled, activating a `.xlsx` or `.xls` file — from the Files listing, a page's
  Links list, an ordinary Markdown link in a page, a search result, or the
  session trail — opens a read-only sheet view in the main pane instead of
  downloading it. Like a board, the open sheet becomes the open item: the row is
  marked active and the session trail records it, so Back and Forward return to
  it. Non-spreadsheet files keep their existing window and download behavior.
- **The viewer is `opencell`, loaded lazily.** The viewer and its bundled
  Mantine/recharts dependencies load only when a spreadsheet is first opened and
  are excluded from the offline precache, like the board editor and the diagram
  engine. Its bundled base stylesheet is neutralized so the app's own surfaces,
  font, and parchment background do not change after a sheet opens; the viewer's
  chrome uses Folio's palette.
- **Nothing is written, and nothing is saved.** Opening a sheet reads the file's
  bytes once. Cell edits the viewer allows live in memory only and disappear when
  the sheet closes; the vault file and the page's Markdown stay byte-for-byte
  unchanged. A file the vault cannot read opens nothing and leaves the app as it
  was.
- **An experimental toggle returns.** The new capability ships behind a
  build-time flag (`VITE_SHEETS=1`, off by default) and the app-level prerelease
  switch on the folder rail (`aria-pressed`, browser-local, never a vault file).
  Either one enables the sheet view. The rail's bottom group therefore holds the
  prerelease toggle beside its one existing control (the tour in the demo, the
  feedback link everywhere else). While the gate is off, spreadsheets download
  exactly as before and no viewer code loads.
- **A new ADR records the decision.** ADR-0039 makes a spreadsheet a view of a
  vault file — never a page, never saved by Folio — the same way a diagram is a
  render of a fence (ADR-0037).

## Capabilities

### New Capabilities

- `spreadsheets`: opening `.xlsx` and `.xls` vault files in the in-app sheet
  view, its lazy loading and palette, its read-only byte-untouched contract, and
  its routes from a file row, a page link, a search result, and the trail.
- `prerelease`: the folder rail's prerelease switch, its browser-local
  persistence, and its rule of enabling features whose build-time flag is off.

### Modified Capabilities

- `files`: activating a spreadsheet file opens the sheet view in the main pane
  rather than downloading it, and its row is marked active while open; all other
  files keep the existing behavior.
- `navigation`: the Files listing's active-row and Links-list rules cover an open
  spreadsheet like an open board.
- `search`: choosing a spreadsheet file result opens the sheet view like other
  routes.
- `workspace`: the folder rail's bottom group now holds the prerelease toggle
  beside the tour or feedback control, which remains the rail's last control.

## Impact

- Dependency: `opencell` (and its transitive Mantine/recharts packages), dynamically
  imported in `src/editor/sheetRuntime.ts`.
- Code: `src/features.ts` and `src/prerelease.ts` (restored from the retired
  reminders toggle), `src/components/FolderRail.tsx` and its CSS, `src/App.tsx`,
  `src/editor/sheetView.tsx`, `src/editor/sheetRuntime.ts`, `src/components/EditorPane.tsx`,
  `src/editor/codemirror.ts`, `src/editor/editor.ts`, `src/vault/assetOpen.ts`,
  `src/components/Sidebar.tsx`, `vite.config.ts`, `playwright.config.ts`,
  `src/index.css`.
- Docs: README feature/preview notes, DESIGN.md sheet-view chrome, ADR-0039,
  CHANGELOG.md regenerated.
- Version: minor bump (0.110.0) for a new user-facing capability, patch bump
  (0.110.1) for the archive commit that syncs the main specs.

## Non-goals

- Saving edits back to a workbook, recalculating formulas, or writing any new
  workbook. `opencell` exports no save operation, and Markdown/vault files stay
  canonical.
- Turning spreadsheets into pages: they produce no page, no searchable content,
  no backlinks, no favorite, and no editor content.
- Supporting formats beyond Excel workbooks (`.xlsx` and `.xls`), such as CSV,
  ODS, or macro-enabled files, and reading workbook contents in search or the
  index.
- Replacing the board editor, the file window/download behavior for other file
  types, or the diagram engine.
- A per-vault prerelease setting, a general settings panel, or a new settings
  store.
- Adding a spreadsheet to the guided demo vault.
