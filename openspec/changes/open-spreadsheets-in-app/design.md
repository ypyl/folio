# Design

## Context

See `proposal.md` for motivation. Today `.xlsx`/`.xls` files are vault files:
the index lists them under `assets/` and `Files`, page links resolve to them
(ADR-0021), and the open gesture (`openVaultPath` in `src/vault/assetOpen.ts`)
either shows displayable bytes in a window or downloads the file. Boards already
show how the main pane hosts another kind of open item: `mode` gains a branch,
`activePath` is the item's path, the trail records it, and the view is loaded
lazily. The experimental gate infrastructure was retired with reminders; the
current tree has neither `src/features.ts` nor `src/prerelease.ts`, and the rail
has a bottom group with one slot control (tour or feedback).

## Goals / Non-Goals

**Goals:**
- Open `.xlsx` and `.xls` files in a main-pane sheet view with `opencell`.
- Load the viewer only on first sheet open and keep it out of startup and the
  offline precache.
- Match Folio's palette without leaking the viewer's bundled reset into the app.
- Gate the feature behind a build flag and the restored prerelease switch.

**Non-Goals:**
- Saving workbooks, recalculating formulas, or supporting other formats.
- Making spreadsheets pages, search content, backlinks, favorites, or editor
  documents.
- Changing how non-spreadsheet files open, or how boards and the board editor
  behave.

## Decisions

**D1: A spreadsheet is an open item in the main pane, not a page or a window.**
`isSheetTarget(path)` in `src/vault/assetOpen.ts` is the one pure
extension rule (`.xlsx`, `.xls`, case-insensitive, anywhere in the vault).
`App`'s `mode` gains `'sheet'`; opening sets `activePath` to the path and stores
`{ path, file }` in sheet state. The existing `activePath` effect appends the
trail entry, and `handleOpenPath` routes a sheet trail entry to the sheet opener,
so Back/Forward reopen it like a board. `handleOpenAsset` (Files, Links, search)
and the editor's link handler route sheet targets to the same opener. The
sidebar marks the open sheet's file row active (`data-active`/`aria-current`).
Alternative: open the viewer in a modal or a new window. Rejected: the main pane
is how Folio hosts an open document (boards), the viewer needs the pane's full
height, and a new window would still look like leaving the app. This is why the
`files`/`navigation`/`search` specs are amended for sheet targets.

**D2: Read through `VaultStorage`, open only after a successful read.**
`handleOpenSheet` calls `storage.readBinary(path)` (ADR-0003/ADR-0021), wraps
the `Blob` as a `File` named with `baseName(path)`, and only then switches mode,
path, and sheet state. A pending-path token guards the async read: another open,
a folder switch, or turning the gate off clears it, so a late read never changes
the app; a failed read changes nothing and leaves the app as it was. Nothing
writes through `VaultStorage`. Leaving the sheet clears the stored `File` so the
workbook's bytes are released.

**D3: `opencell` loads lazily in its own chunk.** A small
`src/editor/sheetRuntime.ts` holds the static imports of `opencell`,
`@mantine/core`, `opencell/styles.css`, and `./sheetIsolation.css`, and exports
the viewer and provider. `SheetView` dynamically imports that runtime only on
first mount, caching one module promise for the session, mirroring `boardView`
and the mermaid engine. `vite.config.ts` adds a dedicated `sheets`
`codeSplitting` group for the runtime and its exclusive packages (Mantine,
recharts, TanStack virtual, and their dependencies) and excludes the chunk(s)
from Workbox precache, so `starting the app` fetches none of it and the offline
install does not carry it. `scripts/check-chunks.mjs` still gates static cycles;
group priorities are verified against the built output so opening a sheet does
not pull the mermaid or Excalidraw chunks. `@mantine/core` becomes a direct
dependency because the app imports its provider in the runtime.

**D4: Palette and isolation.** `SheetView` wraps the viewer in a Folio
`MantineProvider` forced to the light colour scheme, so the viewer cannot switch
the document to Mantine's dark theme on a dark OS setting. The provider's theme
variables are scoped to the sheet host (`cssVariablesSelector`/`getRootElement`
where Mantine supports it); a `.sheet` host class also maps Mantine's surface,
text, border, primary/filled/light, and font variables to Folio tokens
(`--parchment`, `--ivory`, `--near-black`, `--dark-warm`,
`--stone`, `--border`, `--brand`, `--brand-tint`, `--warm-sand`, interface
font). Because `opencell/styles.css` bundles Mantine's global reset (`body`,
`:root`, `*`), `sheetIsolation.css` is imported after it and restates Folio's
`html`, `body`, and `:root` rules with higher specificity (e.g. `html body`,
`:root:root`), so the app's background, font, text colour, and colour scheme are
identical before and after a sheet opens. Alternative: a shadow root. Rejected
as heavier and awkward for Mantine's root-level variables and component context.

**D5: Read-only, in-memory viewer.** The sheet view has no save path: it renders
`OpencellViewer` with the `File`, keyed by `path` so a different workbook
remounts cleanly, and unmounting discards the viewer's in-memory edits. The
status bar shows the path as inert text with no reload control; the right panel
shows no page metadata, as for a board/result. The viewer's own notices report a
malformed, encrypted, or unsupported workbook that the vault could read.

**D6: Restored experimental gate.** `src/features.ts` exports
`features.sheets = import.meta.env.VITE_SHEETS === '1'` (off in shipped builds).
`src/prerelease.ts` restores the browser-local `folio.prerelease` preference and
`usePrerelease`; `App` computes `const sheetsEnabled = features.sheets ||
prerelease` once and passes it down. `FolderRail` regains the `aria-pressed`
prerelease switch with an accessible name, rendered in the bottom group before
the one slot control (tour or feedback) and sized with the other rail controls
including compact touch sizing. While the gate is off, sheet targets go through
the existing `openVaultPath` download path, the sheet branch renders nothing, and
no viewer code is imported. Turning the gate off while a sheet is open resets to
home and drops sheet entries from the trail. `EditorPane` receives
`onSheetLink` only when the gate is on; `CodeMirrorAdapter` routes `.xlsx`/`.xls`
destinations to it when present, else keeps `openVaultTarget`. Playwright's dev
server sets `VITE_SHEETS=1` so the real viewer is exercised in e2e; unit and
integration tests flip `features.sheets` or use the rail switch.

## Risks / Trade-offs

- **Bundle weight** — `opencell` brings Mantine, recharts, and TanStack virtual.
  Lazy loading plus precache exclusion keeps startup and the offline install
  free of them; the build and precache manifest are checked after the chunk
  group is added.
- **Mantine's global reset** — its bundled stylesheet styles `body`/`:root`
  globally. The isolation stylesheet and a computed-style assertion in the e2e
  suite catch regressions if the package's reset changes.
- **In-memory edits are not saved** — the package exports no save API. The spec
  states edits vanish on close and the file is unchanged; the UI is a preview,
  not an editor.
- **Extension-based routing** — a file named `.xlsx` that is not a workbook still
  opens the sheet view and shows the viewer's notice; that is preferable to
  downloading a readable spreadsheet by sniffing and keeps the classification
  pure and testable.

## Migration Plan

No vault data or storage changes. The feature ships behind `VITE_SHEETS` and the
prerelease switch; promoting it later is a separate release change that removes
the flag, the env var, and the gates. No earlier ADR is superseded; ADR-0039
records the decision.
