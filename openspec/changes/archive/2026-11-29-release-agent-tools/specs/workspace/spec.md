# Spec Delta

## REMOVED Requirements

### Requirement: The rail's bottom group holds the feedback control, or the demo's tour

The rail SHALL render the Folio brand as its first control, then the search
trigger, then the add control and one entry per open folder, and a bottom group
held to the rail's bottom edge that SHALL hold exactly one control. While the
guided demo vault is the active folder, and only at viewports wider than the
compact breakpoint, that control SHALL be the tour control. In every other state,
and at or below the compact breakpoint whether or not the demo is open, it SHALL
be the feedback control. Where the browser cannot open local folders, the rail
SHALL show no add control and the app SHALL not invoke the picker. Activating an
entry SHALL make that folder active, and a folder whose stored permission is
pending SHALL request permission rather than opening the picker. Opening the same
folder twice SHALL NOT add a second entry. Switching folders SHALL reset the open
page to the new folder's today journal. The rail SHALL render no entries until
stored folders have resolved, SHALL keep a fixed control size, and SHALL scroll
vertically only. The bottom control SHALL keep its place at the rail's bottom
edge however many folders are listed, SHALL carry an accessible name naming the
action it performs, and SHALL show visible keyboard focus.

The rail SHALL also carry the experimental switch as its own slot immediately
above the bottom group, so the group keeps exactly one control and the tour
control stays the rail's last control. The switch SHALL render in every shell
state and at every width the rail renders at.

The feedback control SHALL open the project's new-issue page, where the bug
report and feature request forms are offered, in a new browser tab, SHALL NOT
navigate the app away from its state, and SHALL change nothing in the vault, the
open page, or the app's stored preferences. The tour control SHALL open the app
tour and SHALL exist only where the tour exists.

#### Scenario: The add control opens the picker and lists the folder

- **WHEN** the user activates the add control and picks a folder
- **THEN** an entry for it appears on the rail and the folder becomes active

#### Scenario: Choosing a rail entry switches the folder

- **WHEN** the user activates an entry that is not active
- **THEN** that folder becomes active and the open page becomes its today journal

#### Scenario: The active entry is distinct

- **WHEN** several folders are listed
- **THEN** the active folder's entry is visually distinct

#### Scenario: A pending folder re-grants without the picker

- **WHEN** the user activates a listed folder whose permission is pending
- **THEN** the app requests permission and shows no picker

#### Scenario: No duplicate entry

- **WHEN** the user picks a folder that is already listed
- **THEN** no duplicate appears and the existing entry becomes active

#### Scenario: No add control where folders cannot be opened

- **GIVEN** a browser that cannot open local folders
- **WHEN** the shell renders
- **THEN** the rail shows no add control while keeping its column

#### Scenario: The demo's rail carries the tour control

- **GIVEN** the guided demo vault is open at a viewport wider than the compact
  breakpoint
- **WHEN** the shell renders
- **THEN** the rail's bottom group holds the tour control and no feedback control

#### Scenario: A real folder's rail carries the feedback control

- **GIVEN** a real folder is open at a viewport wider than the compact breakpoint
- **WHEN** the shell renders
- **THEN** the rail's bottom group holds the feedback control and no tour control

#### Scenario: The compact rail carries the feedback control

- **GIVEN** a viewport at or below the compact breakpoint
- **WHEN** the navigation view is shown
- **THEN** the rail's bottom group holds the feedback control, whether or not the
  guided demo is open

#### Scenario: The bottom control sits at the rail's bottom

- **GIVEN** several folders listed
- **WHEN** the shell renders
- **THEN** the bottom group's control is the rail's last control, held to its
  bottom edge after every folder entry

#### Scenario: The experimental switch sits above the bottom group

- **GIVEN** the guided demo vault is open
- **WHEN** the rail renders
- **THEN** the experimental switch sits between the folder entries and the bottom
  group, and the tour control remains the rail's last control

#### Scenario: The experimental switch is present with no folder

- **GIVEN** no folder is open, or stored folders have not yet resolved
- **WHEN** the rail renders
- **THEN** its experimental switch is present above the bottom group

#### Scenario: The feedback control is present with no folder and while restoring

- **GIVEN** no folder is open, or stored folders have not yet resolved
- **WHEN** the shell renders
- **THEN** the rail shows its feedback control

#### Scenario: The feedback control opens the issue page in a new tab

- **WHEN** the user activates the feedback control
- **THEN** the project's new-issue page opens in a new browser tab and the app
  stays in the state it was in

#### Scenario: Reporting writes nothing

- **WHEN** the user activates the feedback control
- **THEN** no vault file, no stored folder reference, and no app preference changes

**Reason**: The experimental switch's only gated capability, the agent tool
surface, is released, so the switch could change nothing and its slot and two
scenarios go with it. The requirement is restated below without the switch.

**Migration**: The rail's bottom group keeps exactly one control, and nothing
sits between the folder entries and it. No vault content or navigation depends
on the switch's slot.

## ADDED Requirements

### Requirement: The rail's bottom group holds one control and the rail carries no switch

The rail SHALL render the Folio brand as its first control, then the search
trigger, then the add control and one entry per open folder, and a bottom group
held to the rail's bottom edge that SHALL hold exactly one control. While the
guided demo vault is the active folder, and only at viewports wider than the
compact breakpoint, that control SHALL be the tour control. In every other state,
and at or below the compact breakpoint whether or not the demo is open, it SHALL
be the feedback control. Where the browser cannot open local folders, the rail
SHALL show no add control and the app SHALL not invoke the picker. Activating an
entry SHALL make that folder active, and a folder whose stored permission is
pending SHALL request permission rather than opening the picker. Opening the same
folder twice SHALL NOT add a second entry. Switching folders SHALL reset the open
page to the new folder's today journal. The rail SHALL render no entries until
stored folders have resolved, SHALL keep a fixed control size, and SHALL scroll
vertically only. The bottom control SHALL keep its place at the rail's bottom
edge however many folders are listed, SHALL carry an accessible name naming the
action it performs, and SHALL show visible keyboard focus.

The feedback control SHALL open the project's new-issue page, where the bug
report and feature request forms are offered, in a new browser tab, SHALL NOT
navigate the app away from its state, and SHALL change nothing in the vault, the
open page, or the app's stored preferences. The tour control SHALL open the app
tour and SHALL exist only where the tour exists.

#### Scenario: The add control opens the picker and lists the folder

- **WHEN** the user activates the add control and picks a folder
- **THEN** an entry for it appears on the rail and the folder becomes active

#### Scenario: Choosing a rail entry switches the folder

- **WHEN** the user activates an entry that is not active
- **THEN** that folder becomes active and the open page becomes its today journal

#### Scenario: The active entry is distinct

- **WHEN** several folders are listed
- **THEN** the active folder's entry is visually distinct

#### Scenario: A pending folder re-grants without the picker

- **WHEN** the user activates a listed folder whose permission is pending
- **THEN** the app requests permission and shows no picker

#### Scenario: No duplicate entry

- **WHEN** the user picks a folder that is already listed
- **THEN** no duplicate appears and the existing entry becomes active

#### Scenario: No add control where folders cannot be opened

- **GIVEN** a browser that cannot open local folders
- **WHEN** the shell renders
- **THEN** the rail shows no add control while keeping its column

#### Scenario: The demo's rail carries the tour control

- **GIVEN** the guided demo vault is open at a viewport wider than the compact
  breakpoint
- **WHEN** the shell renders
- **THEN** the rail's bottom group holds the tour control and no feedback control

#### Scenario: A real folder's rail carries the feedback control

- **GIVEN** a real folder is open at a viewport wider than the compact breakpoint
- **WHEN** the shell renders
- **THEN** the rail's bottom group holds the feedback control and no tour control

#### Scenario: The compact rail carries the feedback control

- **GIVEN** a viewport at or below the compact breakpoint
- **WHEN** the navigation view is shown
- **THEN** the rail's bottom group holds the feedback control, whether or not the
  guided demo is open

#### Scenario: The bottom control sits at the rail's bottom

- **GIVEN** several folders listed
- **WHEN** the shell renders
- **THEN** the bottom group's control is the rail's last control, held to its
  bottom edge after every folder entry

#### Scenario: The feedback control is present with no folder and while restoring

- **GIVEN** no folder is open, or stored folders have not yet resolved
- **WHEN** the shell renders
- **THEN** the rail shows its feedback control

#### Scenario: The feedback control opens the issue page in a new tab

- **WHEN** the user activates the feedback control
- **THEN** the project's new-issue page opens in a new browser tab and the app
  stays in the state it was in

#### Scenario: Reporting writes nothing

- **WHEN** the user activates the feedback control
- **THEN** no vault file, no stored folder reference, and no app preference changes
