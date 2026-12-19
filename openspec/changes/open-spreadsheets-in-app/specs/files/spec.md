# Spec Delta

## MODIFIED Requirements

### Requirement: Activating a file row opens the file and changes nothing else

Activating a file row — in the Files listing or in a page's Links list — SHALL
open the file: a type the app shows from a copy SHALL be shown in a new window,
and any other type, SVG included, SHALL be downloaded for the operating
system's application. A spreadsheet file (`.xlsx` or `.xls`) with the
spreadsheet feature enabled is the exception: it SHALL open in the sheet view,
becoming the open item in the main pane and entering the session trail, as the
spreadsheets capability defines. For every other file, the file's name SHALL be
used as it is. The file SHALL NOT be written, the page's Markdown SHALL NOT
change, and no app state SHALL change: the open page stays open, the active
marking does not move, the history trail gains no entry, and the search surface
is unchanged. A file the vault can no longer read SHALL open nothing and leave
the app as it is.

#### Scenario: A displayable file opens in a window

- **GIVEN** a vault containing a PDF, with a page open
- **WHEN** the user activates its row
- **THEN** the file opens in a new window and the open page and panes are
  unchanged

#### Scenario: A non-displayable file downloads

- **GIVEN** a vault containing an archive file
- **WHEN** the user activates its row
- **THEN** the browser downloads the file

#### Scenario: An SVG downloads instead of opening as a document

- **GIVEN** a vault containing an SVG file, with a page open
- **WHEN** the user activates its row
- **THEN** the browser downloads the file and no window is opened

#### Scenario: An SVG image in a page still renders

- **GIVEN** an open page holding `![chart](assets/chart.svg)`
- **WHEN** the page renders
- **THEN** the image shows in the page, exactly as before

#### Scenario: Opening a file leaves the session alone

- **GIVEN** a page open with unsaved edits, and a vault holding a file
- **WHEN** the user activates the file's row
- **THEN** the same page stays open, its save state is unchanged, no history
  entry is added, and Back and Forward step where they did before

#### Scenario: A name carrying a percent sign opens the file it names

- **GIVEN** a vault containing a file whose name holds a percent sign
- **WHEN** the user activates its row
- **THEN** the file is read and opened, not a decoded approximation of the name

#### Scenario: An unreadable file opens nothing

- **GIVEN** a file row whose file was deleted outside the app
- **WHEN** the user activates the row
- **THEN** nothing opens and the app remains as it was

#### Scenario: A spreadsheet opens in the sheet view

- **GIVEN** a vault containing a `.xlsx` workbook, with the spreadsheet feature
  enabled and a page open
- **WHEN** the user activates its row
- **THEN** the sheet view opens in the main pane, its row is marked active, the
  history trail records it, no download starts, and the file's bytes are
  unchanged

### Requirement: A page's files are listed in its Links list

When a page is open, the Links list SHALL include one row per file the page
references, after its page rows, labelled with the file's name, marked with an
`a` badge, and listed in the order the references appear, and never dimmed or
marked as the open page. Files SHALL be the only file rows besides boards; a
page's files SHALL NOT appear among the Links page rows, which list page
references only. Activating a file row SHALL open the file; a spreadsheet row
SHALL open the sheet view when the spreadsheet feature is enabled, as the
spreadsheets capability defines. While the active folder is loading the list
SHALL show the loading placeholder. Board references share this list.

#### Scenario: A page's files appear in the Links list

- **GIVEN** an open page whose content links a file and references a page
- **WHEN** the user looks at the Links section
- **THEN** it lists the file, marked with an `a` badge, and the page row carries
  no `a` badge

#### Scenario: A page's files are not page rows

- **GIVEN** an open page whose content links a file and references a page
- **WHEN** the user looks at the Links page rows
- **THEN** they list only the page, and no file row appears among them

#### Scenario: A file row opens instead of navigating

- **GIVEN** an open page whose Links list includes a non-spreadsheet file row
- **WHEN** the user activates that row
- **THEN** the file opens and the editor keeps showing the same page with the
  same active marking

#### Scenario: A page's spreadsheet link opens the sheet view

- **GIVEN** an open page that links a spreadsheet, with the spreadsheet feature
  enabled
- **WHEN** the user activates its file row in the Links list
- **THEN** the sheet view opens in the main pane and the page's Markdown is
  unchanged

#### Scenario: A page with no files shows no file rows

- **GIVEN** an open page that references pages but no files
- **WHEN** the user opens the Links section
- **THEN** it lists its page rows and no file rows, with no empty-state copy
