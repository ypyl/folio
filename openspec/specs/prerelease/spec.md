# prerelease Specification

## Purpose

An app-level preference on the folder rail that turns on features shipped behind
a build-time flag, stored in the browser, shared by every vault, and never
written to a vault.

## Requirements

### Requirement: A prerelease toggle lives on the folder rail

The folder rail SHALL offer a control that turns prerelease mode on and off in
every shell state, the compact shell included. The control SHALL carry an
accessible name and report its state with `aria-pressed`. It SHALL sit in the
rail's bottom group before the tour or feedback control, which SHALL remain the
rail's last control.

#### Scenario: The control turns the mode on and off

- **GIVEN** prerelease mode is off
- **WHEN** the user activates the prerelease control
- **THEN** the mode turns on and the control reports `aria-pressed="true"`, and a
  second activation turns it off again

#### Scenario: The toggle sits before the bottom control

- **GIVEN** the shell renders with the tour or feedback control
- **WHEN** the rail's controls are read in order
- **THEN** the prerelease control precedes the tour or feedback control, which is
  the rail's last control

#### Scenario: The toggle renders in every shell state

- **GIVEN** the compact shell, or no folder open, or stored folders restoring
- **WHEN** the rail renders
- **THEN** the prerelease control is present

### Requirement: Prerelease mode persists across reloads

Prerelease mode SHALL be stored as a browser-local app preference, not as vault
content: it SHALL be the same for every vault, survive a reload, and write no
vault file. Where browser storage is unavailable, the mode SHALL read as off.

#### Scenario: The mode survives a reload

- **GIVEN** prerelease mode is on
- **WHEN** the app reloads
- **THEN** the mode is still on and the control still reports it

#### Scenario: The mode writes no vault file

- **GIVEN** a folder open and prerelease mode on
- **WHEN** the user examines the vault
- **THEN** no vault file records the mode

#### Scenario: Without browser storage the mode reads as off

- **GIVEN** browser storage throws when read
- **WHEN** the app starts
- **THEN** prerelease mode is off and the app still runs

### Requirement: Prerelease mode enables features that ship behind a flag

While prerelease mode is on, a feature whose build-time flag is off SHALL behave
as if its flag were on. While the mode is off, the build-time flag SHALL decide,
so the shipped build's behavior is unchanged.

#### Scenario: The mode enables a gated feature

- **GIVEN** a feature whose build-time flag is off and prerelease mode on
- **WHEN** the user uses that feature
- **THEN** it behaves as if its build-time flag were on

#### Scenario: Turning the mode off restores the shipped behavior

- **GIVEN** prerelease mode is on and a feature's build-time flag is off
- **WHEN** the user turns the mode off
- **THEN** the feature's surface is absent again
