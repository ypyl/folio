# Spec Delta

## ADDED Requirements

### Requirement: The path group reloads the open page on request

The status bar's path group SHALL carry a reload control beside the open item's
name while that item is a page or journal day whose file the folder holds.
Activating it SHALL make the file's text the page's text, and the page SHALL then
read clean. The control SHALL NOT appear for a page with no file yet, a board, an
asset, search results, or the no-folder state.

#### Scenario: The open page's path carries the control

- **GIVEN** a page open whose file exists in the folder
- **WHEN** the status bar renders
- **THEN** its path group carries a reload control, named for the page and for
  reading its file again

#### Scenario: A page with no file has nothing to reload

- **GIVEN** a page open that has no file in the folder yet
- **WHEN** the status bar renders
- **THEN** its path group carries no reload control

#### Scenario: A board and the no-folder state offer no reload

- **GIVEN** a board open, and then no folder open
- **WHEN** the status bar renders in each state
- **THEN** its path group carries no reload control in either

#### Scenario: Reloading shows the file's text

- **GIVEN** a page open, showing text the file no longer holds
- **WHEN** the user activates the reload control
- **THEN** the page shows the file's text and its save state reads clean

#### Scenario: The reloaded page's references follow the file

- **GIVEN** a page open whose file was edited outside the app to name a page it
  did not name before
- **WHEN** the user reloads that page
- **THEN** the page's References list carries the new link and the named page's
  backlinks name the reloaded page

### Requirement: Reloading a page with unsaved edits asks before discarding them

A page whose draft carries unsaved edits SHALL be asked before a reload replaces
it: a confirmation naming the page and saying its unsaved edits are discarded,
with Cancel focused and Escape acting as Cancel. The reload SHALL happen only on
confirmation, and a dismissal SHALL leave the page's text, its draft, and the
folder unchanged.

#### Scenario: The confirmation names the page and the loss

- **GIVEN** a page open with unsaved edits
- **WHEN** the user activates the reload control
- **THEN** a confirmation names the page, says the unsaved edits are discarded,
  and starts with Cancel focused

#### Scenario: Cancelling keeps the unsaved edits

- **GIVEN** the reload confirmation is open on a page with unsaved edits
- **WHEN** the user cancels it, by its control or with Escape
- **THEN** the page keeps its unsaved edits and neither the draft nor the file
  changes

#### Scenario: Confirming shows the file's text and keeps it unwritten

- **GIVEN** the reload confirmation is open on a page with unsaved edits
- **WHEN** the user confirms
- **THEN** the file's text becomes the page's text, the page reads clean, and the
  discarded edits are never written to the folder

### Requirement: A failed reload keeps the page and says so

A reload whose read fails SHALL leave the page's text, its draft, and its
references as they were, and the status bar SHALL report "Reload failed". The
report SHALL clear on a reload that succeeds, when the open page's save state
changes, and when another page opens.

#### Scenario: A failed reload leaves the page as it was

- **GIVEN** a page open with unsaved edits, and a file the app can no longer read
- **WHEN** the user reloads that page and confirms
- **THEN** the page keeps its own text and its draft keeps the edits

#### Scenario: The failure is not silent

- **WHEN** a reload fails
- **THEN** the status bar reports "Reload failed"

#### Scenario: The report clears

- **GIVEN** the status bar reports "Reload failed"
- **WHEN** the user reloads the page successfully, edits it, or opens another
  page
- **THEN** the bar reports the page's save state again
