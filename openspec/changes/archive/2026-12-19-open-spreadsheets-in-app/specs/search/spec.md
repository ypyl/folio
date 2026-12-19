# Spec Delta

## MODIFIED Requirements

### Requirement: Selecting a result opens it

Choosing a page or journal-day result, or pressing Enter on the active row,
SHALL open that page exactly as choosing it in the sidebar would, and SHALL
close the dropdown while keeping the query. When the result's match falls in a
block of the page, opening SHALL scroll that block into view and frame it,
together with every other block of the page that holds a match; a result with no
text match SHALL open without a mark. A journal day with no note SHALL open
blank and create nothing until the first save. Choosing a board result SHALL
open the board. Choosing a file result SHALL open the file instead of
navigating; a spreadsheet file result with the spreadsheet feature enabled SHALL
open in the sheet view and become the open item.

#### Scenario: Choosing a result opens its page

- **WHEN** the user chooses a page result
- **THEN** the editor pane shows that page and the dropdown closes

#### Scenario: A page result opens at its match

- **GIVEN** a page whose match falls below its opening lines
- **WHEN** the user opens that result
- **THEN** the page opens with the matching block scrolled into view and framed

#### Scenario: A title-only match opens unmarked

- **WHEN** the user opens a result whose match is only in the title
- **THEN** the page opens at the top with no marked block

#### Scenario: Opening keeps the query

- **WHEN** the user opens a page from the results
- **THEN** the dropdown closes and the query remains

#### Scenario: A journal day with no note opens blank

- **WHEN** the user chooses a journal-day result with no note
- **THEN** a blank page opens and the file is created only on first save

#### Scenario: A board result opens the board

- **WHEN** the user chooses a board result
- **THEN** the board opens, the dropdown closes, and the query remains

#### Scenario: A file result opens the file

- **WHEN** the user chooses a PDF file result
- **THEN** the file opens, the spotlight closes, the query remains, and the same
  page stays open behind it

#### Scenario: A spreadsheet result opens the sheet view

- **GIVEN** the spreadsheet feature is enabled and a search matches a
  spreadsheet file by name
- **WHEN** the user chooses that file result
- **THEN** the sheet view opens in the main pane, the spotlight closes, and the
  query remains
