# Spreadsheets

An Excel workbook in the vault — `.xlsx` or `.xls` — opens in the main pane
instead of downloading when the experimental spreadsheet feature is on. Turn on
**Prerelease features** in the folder rail to try it in the demo.

> Demo guide. #Welcome has the table of contents.

## A workbook in the vault

[The demo budget](assets/budget.xlsx) is a real Excel workbook stored in
`assets/`. Activating this link, or its row in the Files listing, opens it in
the sheet view. Two sheets are inside: `Budget` and `Plan`; switch between them
with the sheet tabs.

## A preview, not a save

The viewer shows the workbook's sheets, values, and layout. Click a cell and
type: the edit stays in this view only, and closing the sheet throws it away.
The file's bytes are never written, and no page's Markdown changes. See #Assets
for how vault files stay plain files.

## It loads only when you open it

The spreadsheet viewer is fetched the first time a workbook is opened, not when
the app starts, and it is not part of the offline install. A later workbook in
the same session reuses it.
