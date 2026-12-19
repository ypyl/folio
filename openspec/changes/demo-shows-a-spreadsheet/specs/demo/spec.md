# Spec Delta

## MODIFIED Requirements

### Requirement: The demo holds a worked example of every content kind

The demo SHALL be seeded with pages, journal days including today, a board,
assets including an Excel workbook, pins, and reminder rules. The Welcome page
SHALL be a table of contents whose entries open guide pages for references,
links and backlinks, Contents, journal, reminders, boards, assets, search,
editing and tasks, presentation, diagrams, and spreadsheets.

#### Scenario: The demo's Files listing covers every kind

- **WHEN** the demo opens and the sidebar renders
- **THEN** Files lists its pages, a board, and assets including the workbook,
  and the Journal calendar marks the days that have a note

#### Scenario: The Welcome page is a table of contents

- **WHEN** the Welcome page opens
- **THEN** it lists one entry per guide page and each entry opens that page

#### Scenario: Each guide explains and demonstrates its feature

- **WHEN** the user opens any guide page
- **THEN** the page explains the feature and the demo's own content demonstrates
  it, including a reference badge, a Contents tree, a journal day, a reminder
  rule, a board reference, a vault asset, a workbook link, or a drawn diagram
  where that feature applies

#### Scenario: The demo's references resolve

- **WHEN** the demo is indexed
- **THEN** every reference resolves to a demo page, journal day, or board,
  except the reference the References page explicitly identifies as missing

#### Scenario: The demo's board and assets are real demo files

- **WHEN** the user opens the demo board or a demo asset
- **THEN** the board opens in the board view and the asset opens from the
  demo's own storage

#### Scenario: The demo's workbook opens in the sheet view

- **GIVEN** the demo is open and the spreadsheet feature is enabled
- **WHEN** the user activates the budget workbook from the Spreadsheets guide
- **THEN** the sheet view opens in the main pane and shows the demo workbook's
  sheets and values

#### Scenario: Today's reminders land in today's journal

- **GIVEN** the demo holds reminder rules that match today
- **WHEN** the user opens today's journal
- **THEN** the due reminders are written into that note as task items
