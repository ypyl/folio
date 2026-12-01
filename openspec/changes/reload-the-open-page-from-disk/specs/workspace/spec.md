# Spec Delta

## MODIFIED Requirements

### Requirement: The status bar spans the wide workspace

At viewports wider than the compact breakpoint, the shell SHALL render a thin
status bar as a full-width row beneath the workspace, present in every state:
with a folder open, while it loads, on search results, on an open board, and on
the no-folder state. It SHALL show the open item's file path as a breadcrumb, a
status group holding the save-state text and the loading label, and at its
trailing edge the active folder's name and how many notes it holds, with the
running version beside them. A group SHALL be empty when it has no source, and
the bar SHALL sit outside the panes' scroll regions, so its content never
scrolls. The bar's display-only content SHALL perform no action; its controls
SHALL be the running version's disclosure, the open page's name where it has a
Files row, the reload control in the path group where the open item has a file
to read again, and, while the gate is on, the session activity's disclosure. The
bar SHALL NOT hold a Back, Forward, or Today control: those live on the Journal
section's summary row. At or below the compact breakpoint the bar SHALL NOT
render; the compact navigation bar takes its place.

#### Scenario: The bar is present in every state

- **GIVEN** the app on the no-folder state
- **WHEN** the shell renders
- **THEN** the status bar is present with its groups empty and no navigation
  control in it

#### Scenario: An open page fills the path group

- **WHEN** the user opens a page
- **THEN** the bar shows the page's file path as a breadcrumb

#### Scenario: The loading label shows in the bar

- **WHEN** the active folder is loading
- **THEN** the bar shows the loading label

#### Scenario: The bar shows the running version

- **GIVEN** a viewport wider than the compact breakpoint
- **WHEN** the shell renders in any state
- **THEN** it shows the version beside the folder's name and its note count, as a
  control that discloses the build's recent changes

#### Scenario: The note count is the same before and after the index lands

- **GIVEN** a folder that holds notes, and an index that is still building
- **WHEN** the bar first renders and again once the index lands
- **THEN** the count beside the folder's name is the same number both times

#### Scenario: The note count leaves out what the folder holds besides notes

- **GIVEN** a folder holding notes, an image asset, a board, and its `.folio`
  state
- **WHEN** the bar renders its folder group
- **THEN** the count is the number of notes alone

#### Scenario: The bar carries no session navigation

- **WHEN** the shell renders in any state
- **THEN** the status bar holds no Back, Forward, or Today control, and those
  controls appear on the Journal section's summary row

#### Scenario: The bar stays put while panes scroll

- **WHEN** the user scrolls a pane beneath the status bar
- **THEN** the bar remains fixed at the shell's bottom

#### Scenario: The bar performs no actions

- **WHEN** the user activates the breadcrumb's directory segments, the status
  text, or the folder name
- **THEN** nothing happens

#### Scenario: The wide bar names the open page

- **GIVEN** a viewport wider than the compact breakpoint and a page open
- **WHEN** the shell renders
- **THEN** the open page's name is a control that reveals its row in Files

#### Scenario: The reload control is the path group's

- **GIVEN** a viewport wider than the compact breakpoint and a page open whose
  file exists
- **WHEN** the shell renders
- **THEN** the path group carries the reload control beside the page's name, and
  the status and folder groups keep their own content

#### Scenario: The activity disclosure appears only while the gate is on

- **GIVEN** a viewport wider than the compact breakpoint
- **WHEN** the shell renders with the gate off and again with it on
- **THEN** the bar carries no activity control in the first state and carries it
  in the second

#### Scenario: The compact shell carries no status bar controls

- **GIVEN** a viewport at or below the compact breakpoint
- **WHEN** the shell renders
- **THEN** no status bar is drawn, so the activity disclosure is absent and the
  compact app bar is unchanged
