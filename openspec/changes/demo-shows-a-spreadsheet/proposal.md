# Proposal

## Why

The guided demo is the app's worked example of every feature, and its spec says
so: one guide page per capability, each explaining a feature while the demo's
own content demonstrates it. Spreadsheets shipped after the guide was written, so
the one page a newcomer reads has no chapter for them and the demo vault holds
no workbook to open (ADR-0034, ADR-0039).

## What Changes

- **The demo seeds a real workbook.** `assets/budget.xlsx` is a small two-sheet
  Excel workbook bundled with the demo's assets and served from the demo's
  in-memory storage, byte-identical to a real vault file.
- **A Spreadsheets guide page** explains the sheet view in the same voice and
  shape as the other chapters: the workbook link, what opens in the main pane
  when the experimental spreadsheet feature is enabled, that the view writes
  nothing and discards edits on close, and that the viewer loads only on first
  open. The page links `#Welcome` like every guide.
- **The Welcome table of contents gains its entry**, and its assets row and
  quick-try list mention the workbook; the Assets guide points to the workbook
  and the new chapter.
- **The demo spec and journey test cover it**: the guide list gains
  spreadsheets, the Files-listing/guide scenarios name the workbook, and the e2e
  demo journey opens the chapter and the real sheet view (the e2e runs with the
  spreadsheet flag on).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `demo`: the requirement "The demo holds a worked example of every content
  kind" gains a workbook among its assets and spreadsheets among its guide
  chapters, with a scenario that the demo workbook opens in the sheet view when
  the spreadsheet feature is enabled.

## Impact

- `src/demo/vault/assets/budget.xlsx` (new binary), `src/demo/vault/pages/Spreadsheets.md`
  (new), `src/demo/vault/pages/Welcome.md`, `src/demo/vault/pages/Assets.md`,
  `src/demo/content.ts`, `src/demo/content.test.ts`, `tests/e2e/demo.spec.ts`,
  `README.md`.
- No app code, no viewer code, and no dependency: the sheet view and the demo
  storage already read files from the demo vault.

## Non-goals

- Changing the spreadsheet viewer, its gating, its lazy chunks, or how a real
  workbook is opened.
- Adding charts, formulas, or editing/saving to the demo workbook; it is a small
  stored-values workbook with two visible sheets.
- Changing the tour, the other guides, the journal templates, or the demo's
  session-only rule.
