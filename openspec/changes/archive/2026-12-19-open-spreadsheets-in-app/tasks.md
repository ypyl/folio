# Tasks

## 1. Restore the experimental gate

- [x] 1.1 Add `src/features.ts` with `features.sheets` read from
  `import.meta.env.VITE_SHEETS === '1'` (off by default); verify `npx tsc -b`
  passes and a unit test confirms the flag is false without the env var.
- [x] 1.2 Add `src/prerelease.ts` (`readPrerelease`, `writePrerelease`,
  `usePrerelease`, key `folio.prerelease`) and `src/prerelease.test.ts`; verify
  the tests pin reading, writing, persistence across a remount, and the storage
  failure fallback.
- [x] 1.3 Restore the prerelease switch in `FolderRail.tsx` and its CSS inside
  the bottom group before the tour/feedback control, sized for wide and compact
  rails; verify `FolderRail.test.tsx` pins `aria-pressed`, the accessible name,
  the callback, and the switch-before-last-control DOM order.
- [x] 1.4 Compute `sheetsEnabled = features.sheets || prerelease` once in `App`,
  pass the rail props, and verify integration tests flip either side of the gate.

## 2. Add sheet classification, view, and routing

- [x] 2.1 Add pure `isSheetTarget` to `src/vault/assetOpen.ts` (`.xlsx`/`.xls`,
  case-insensitive, any folder) with unit tests in `assetOpen.test.ts`.
- [x] 2.2 Add `src/editor/sheetView.tsx`, `src/editor/sheetRuntime.ts`,
  `src/editor/sheetIsolation.css`, and `src/editor/sheetView.module.css`:
  lazily import the runtime, cache one promise, render `OpencellViewer` in the
  Folio-themed provider, show loading and load-failure surfaces; verify
  `sheetView.test.tsx` pins lazy loading, file rendering, and failure copy.
- [x] 2.3 Add `mode: 'sheet'` and `handleOpenSheet` in `App.tsx`: read bytes via
  `storage.readBinary`, wrap as a named `File`, guard pending reads against other
  opens/folder switches, set the open item and trail, route Back/Forward and the
  main pane, and clear the workbook state on leaving; verify App integration
  tests cover Files, Links, search, trail, failure, and no writes.
- [x] 2.4 Mark the open sheet's file row active in `Sidebar.tsx` and verify the
  integration test and existing sidebar tests keep active marking and windowing
  intact.
- [x] 2.5 Route `.xlsx`/`.xls` Markdown links to the sheet opener via new
  `EditorPane`/`CodeMirrorAdapter` hooks only while gated, falling through to
  `openVaultTarget` when off; verify CodeMirror and EditorPane tests cover both.
- [x] 2.6 Enforce the gate on every route (Files, Links, search, editor link,
  trail): while off, spreadsheets download through `openVaultPath`; turning the
  gate off while a sheet is open returns home and prunes sheet trail entries;
  verify tests for the off, on, and turned-off cases.

## 3. Dependency, lazy chunk, and offline install

- [x] 3.1 Install `opencell` and its peer-compatible `@mantine/core` directly in
  `package.json`; verify `npm install` succeeds and the lockfile is updated.
- [x] 3.2 Add a `sheets` `codeSplitting` group and Workbox `globIgnores` entries
  in `vite.config.ts` for the sheet runtime chunk(s) and CSS; verify
  `npm run build` passes `check-chunks.mjs` and the built service-worker
  precache manifest excludes them.
- [x] 3.3 Set `VITE_SHEETS=1` for the Playwright dev server in
  `playwright.config.ts` so the real viewer is exercised while the shipped build
  hides it; verify the e2e webServer starts with the flag.

## 4. Palette, isolation, and documentation

- [x] 4.1 Map Mantine's variables to Folio tokens on the sheet host and restore
  Folio's `html`/`body`/`:root` rules in `sheetIsolation.css`; verify computed
  body background, font, text colour, and colour scheme are identical before and
  after opening a sheet in e2e.
- [x] 4.2 Add `adr/0039-a-spreadsheet-is-a-view-of-a-file.md` and its index row,
  document the sheet view in `DESIGN.md`, document spreadsheets and prerelease
  mode in `README.md`, and regenerate `CHANGELOG.md`; verify the files render and
  the docs match the shipped behavior.

## 5. Integration verification

- [x] 5.1 Add `tests/e2e/spreadsheets.spec.ts` with a valid `.xlsx` fixture:
  open from the Files row and page link, assert the rendered sheet values and no
  popup/download, assert the file bytes are unchanged after an in-memory edit,
  step Back/Forward, assert no sheet chunk fetches before opening, and assert
  the app's body styles survive the viewer.
- [x] 5.2 Run the full gates: `vitest run`, `npx tsc -b`, `npx oxlint
  --deny-warnings --format=agent`, `npm run fmt:check`, `npm run build`, and
  `npm run test:e2e`.

## Workflow follow-up

- Bump `package.json` to 0.110.0, commit the feature as `feat: ...` with code,
  tests, docs, delta specs, and ADR; amend to include the regenerated
  `CHANGELOG.md`.
- Archive the change with the OpenSpec CLI, syncing the main specs and moving
  the change directory, bump `package.json` to 0.110.1, and commit the archive.
- Push `master` to both remotes and publish GitHub Release `v0.110.0` at the
  feature commit, marked latest.

