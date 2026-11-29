# Spec Delta

## MODIFIED Requirements

### Requirement: An action taken on the user's behalf is recorded

When an action is performed on the user's behalf, the app SHALL record one entry
naming the action, the vault path it touched, what changed, and when. Recording
SHALL happen whether or not the path belongs to the page that is open, and SHALL
happen for every such action, not only the ones a surface shows.

#### Scenario: An action on an unopened page is recorded

- **GIVEN** a folder open
- **WHEN** an action changes a page that is not open
- **THEN** the record gains an entry naming that page's path

#### Scenario: An action on the open page is recorded

- **GIVEN** a folder open and a page open
- **WHEN** an action changes that page
- **THEN** the record gains an entry naming its path

### Requirement: The status bar offers the record behind a disclosure

At viewports wider than the compact breakpoint, the status bar SHALL carry one
control that reports whether its panel is open and shows how many actions the
session recorded, and SHALL open, on activation, a panel anchored above the bar's
trailing edge listing the entries newest first. Each row SHALL name the action,
the path, and the time, and activating a row SHALL open the page it names. An
ordinary dismissal SHALL close the panel: a second activation, a pointer press
outside it, `Escape`, or the shell losing focus. Opening or closing the panel
SHALL NOT write to the vault or to any stored preference.

#### Scenario: The entry reports the count and opens the panel

- **GIVEN** three recorded actions
- **WHEN** the user activates the status bar's activity control
- **THEN** a panel opens above the bar listing those three entries, newest first

#### Scenario: A row opens its page

- **GIVEN** a panel listing an entry that names a page
- **WHEN** the user activates that row
- **THEN** that page opens

#### Scenario: A dismissal closes the panel

- **GIVEN** the panel open
- **WHEN** the user presses `Escape`, presses outside the panel, or activates the
  control again
- **THEN** the panel closes and the control reports it closed

#### Scenario: The compact shell carries no activity control

- **GIVEN** a viewport at or below the compact breakpoint
- **WHEN** the shell renders
- **THEN** no activity control and no panel are drawn, and the compact app bar's
  status line is unchanged

## REMOVED Requirements

### Requirement: Nothing is recorded or shown while the gate is off

**Reason**: The capability is released; the gate is gone, so there is no
gate-off state to describe. The record's own code, its tests, and its trace
event stay exactly as they are.

**Migration**: The activity control renders whenever the shell renders at a wide
viewport, and every action records. Nothing else changes.
