# Spec Delta

## MODIFIED Requirements

### Requirement: Back and Forward controls move through the trail

The app SHALL provide a Back and a Forward control that step the cursor one
entry earlier or later and open the page or board it then marks, at the place it
was left at. Neither control SHALL add an entry. Each SHALL be unavailable when
there is no entry in its direction, and each SHALL name its action for assistive
technology.

#### Scenario: Back returns to where you came from

- **GIVEN** the user opened Alpha and then Beta
- **WHEN** the user activates Back
- **THEN** Alpha opens and the cursor marks Alpha

#### Scenario: Back returns to a board's page

- **GIVEN** the user opened a page and then a board
- **WHEN** the user activates Back
- **THEN** the page opens, the board leaves the main pane, and the cursor marks
  the page

#### Scenario: Forward returns to what you backed out of

- **GIVEN** the trail is Alpha, Beta with the cursor on Alpha after Back
- **WHEN** the user activates Forward
- **THEN** Beta opens and the cursor marks Beta

#### Scenario: Stepping does not add entries

- **GIVEN** the trail is exactly Alpha, Beta with the cursor on Beta
- **WHEN** the user activates Back and then Forward
- **THEN** the trail is still exactly Alpha, Beta

#### Scenario: The controls report when there is nowhere to go

- **GIVEN** the trail holds only the entry that is open
- **WHEN** the workspace renders
- **THEN** both Back and Forward are unavailable

#### Scenario: Each control names its action

- **WHEN** the workspace renders
- **THEN** each control is reachable by an accessible name reading "Back" or
  "Forward"

#### Scenario: Back returns to the place you left in the page

- **GIVEN** a page scrolled down, and a reference on it that the user follows
- **WHEN** the user activates Back
- **THEN** the page opens and the editor pane shows the offset it was left at

#### Scenario: Forward returns to the place you left in the page

- **GIVEN** a page following another, scrolled down, and the user has stepped
  Back
- **WHEN** the user activates Forward
- **THEN** that page opens and the editor pane shows the offset it was left at

#### Scenario: A step restores the place of a page left at the top

- **GIVEN** a page the user never scrolled, and the trail holds the page after it
- **WHEN** the user activates Back
- **THEN** the page opens at the top

## ADDED Requirements

### Requirement: A remembered place lives only for the session

The app SHALL remember the offset a page was left at for the current session
only. It SHALL hold no more places than the trail holds entries, dropping a place
as the trail drops its entry, and SHALL NOT write a place to the vault or to any
browser storage: a reload SHALL start with every page at the top, and switching
the active folder SHALL clear the remembered places with the trail.

#### Scenario: A reload starts every page at the top

- **GIVEN** the user scrolled a long page down and followed a reference
- **WHEN** the app reloads and the user opens that page
- **THEN** it opens at the top and Back is unavailable

#### Scenario: Nothing is written anywhere

- **WHEN** the user scrolls pages and steps Back and Forward through them
- **THEN** no vault file changes and no remembered place is written to browser
  storage
