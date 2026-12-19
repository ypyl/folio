# spreadsheets Specification

## Purpose

Open the vault's Excel workbooks (`.xlsx` and legacy `.xls`) in a read-only
sheet view inside the main pane, without downloading them or writing the file.

## Requirements

### Requirement: A spreadsheet opens in the sheet view

With the spreadsheet feature enabled, activating a vault file whose name ends in
`.xlsx` or `.xls`, ignoring case, SHALL open it in the sheet view in the main
pane, whatever route activated it: the Files listing, a page's Links list, an
ordinary Markdown link in a page, a search result, or Back and Forward. The open
sheet SHALL become the open item, with its row in the Files listing marked
active and its path recorded in the session trail like a board.

#### Scenario: A Files row opens the sheet view

- **GIVEN** a vault holding `assets/q3.xlsx` and a page open
- **WHEN** the user activates the file's row in the Files listing
- **THEN** the main pane shows the sheet view, no window opens and no download
  starts, and the row is marked active

#### Scenario: A page link opens the sheet view

- **GIVEN** an open page holding `[Q3 report](assets/q3.xlsx)`
- **WHEN** the user activates that link
- **THEN** the sheet view opens in the main pane and the page's Markdown is
  unchanged

#### Scenario: A search result opens the sheet view

- **GIVEN** a search whose Files group matches `q3.xlsx`
- **WHEN** the user chooses that file result
- **THEN** the sheet view opens in the main pane and the spotlight closes

#### Scenario: Back and Forward reopen the sheet

- **GIVEN** a page was open, then its linked spreadsheet was opened
- **WHEN** the user steps Back and then Forward
- **THEN** the page returns, then the sheet view returns, with no download

### Requirement: The sheet viewer loads only when a spreadsheet opens

The spreadsheet viewer and its bundled dependencies SHALL load only when a
spreadsheet is first opened. Starting the app SHALL NOT fetch or preload the
viewer, the offline install SHALL NOT include it, and opening a second
spreadsheet SHALL reuse the already loaded viewer.

#### Scenario: Starting the app fetches no sheet viewer

- **GIVEN** a vault holding a spreadsheet
- **WHEN** the app starts with no spreadsheet opened
- **THEN** it does not fetch or preload the sheet viewer

#### Scenario: Opening a spreadsheet loads the viewer

- **GIVEN** the app running with no spreadsheet opened
- **WHEN** the user opens a spreadsheet
- **THEN** the viewer loads and the workbook's sheets render in the main pane

### Requirement: The sheet view reads the workbook and writes nothing

The sheet view SHALL read the workbook file's bytes once and render its sheets,
values, and layout in the viewer. It SHALL NOT write the vault file or any page's
Markdown. Cell edits the viewer accepts SHALL live only in memory and disappear
when the sheet closes, and opening, viewing, or closing a sheet SHALL create and
change no vault file.

#### Scenario: A workbook renders its sheet

- **GIVEN** a vault holding a valid `.xlsx` file
- **WHEN** the user opens it
- **THEN** the viewer shows the workbook's sheet names and cell values

#### Scenario: An in-memory edit changes no file

- **GIVEN** an open spreadsheet
- **WHEN** the user edits a cell in the viewer and closes the sheet
- **THEN** the file's bytes on disk are unchanged, no file was created, and
  reopening the sheet shows the stored value

#### Scenario: Opening writes nothing

- **GIVEN** an open page with unsaved edits and a spreadsheet in the vault
- **WHEN** the user opens the spreadsheet
- **THEN** the vault holds the same files and bytes as before, and the page's
  Markdown is unchanged

### Requirement: An unreadable spreadsheet opens nothing

A spreadsheet whose bytes the vault cannot read SHALL open nothing and leave the
open item, its content, and the vault as they were. A readable workbook the
viewer cannot parse SHALL still open in the sheet view and report the problem in
the viewer's own notice.

#### Scenario: A missing file opens nothing

- **GIVEN** a Files row for a spreadsheet deleted outside the app
- **WHEN** the user activates the row
- **THEN** the sheet view does not open and the app stays on its open item

#### Scenario: A malformed workbook reports in the viewer

- **GIVEN** a vault holding a spreadsheet file whose bytes are not a workbook
- **WHEN** the user opens it
- **THEN** the sheet view opens and shows the viewer's notice instead of a grid

### Requirement: The sheet view uses the app's palette without changing the app

The sheet view SHALL use Folio's warm parchment surface, ink-blue accent, warm
ivory and sand surfaces, warm text, hairline borders, and interface font, scoped
to the sheet surface. Showing a sheet SHALL NOT change the rest of the app's
body font, body text colour, parchment background, or other panes' colours.

#### Scenario: The sheet view uses the app's palette

- **GIVEN** an open spreadsheet
- **WHEN** the sheet view's chrome renders
- **THEN** its surface, accent, text, borders, and font use the app's design
  tokens

#### Scenario: The viewer styles do not leak into the app

- **GIVEN** a page open with the app's parchment background and interface font
- **WHEN** the user opens a spreadsheet and returns to the page
- **THEN** the page's background, font, and text colour are unchanged

### Requirement: The spreadsheet feature is gated by the experimental switch

While the spreadsheet feature's build-time flag is off and prerelease mode is
off, `.xlsx` and `.xls` files SHALL keep the existing file behavior: the browser
downloads them, the sheet view renders nothing, and the viewer code does not
load. When the build-time flag is on or prerelease mode is on, the sheet view
opens. Turning prerelease mode off while a sheet is open SHALL close it and
restore the download behavior.

#### Scenario: With the gate off a spreadsheet downloads

- **GIVEN** the build-time flag is off and prerelease mode is off
- **WHEN** the user activates a `.xlsx` file row
- **THEN** the browser downloads the file, no sheet view renders, and the
  viewer is not fetched

#### Scenario: Prerelease mode turns the sheet view on

- **GIVEN** the build-time flag is off and prerelease mode is on
- **WHEN** the user activates a `.xlsx` file row
- **THEN** the sheet view opens in the main pane and no download starts

#### Scenario: Turning the mode off closes the open sheet

- **GIVEN** a sheet open with prerelease mode on and the build flag off
- **WHEN** the user turns prerelease mode off
- **THEN** the sheet view closes, the app returns to its home journal, and
  `.xlsx` files download again
