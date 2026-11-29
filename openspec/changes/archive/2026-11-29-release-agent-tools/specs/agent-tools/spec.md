# Spec Delta

## REMOVED Requirements

### Requirement: The surface exists only while the agent gate is on

**Reason**: The capability is released, and the gate's other half (the
experimental switch) retired with it (`release-reminders` removed the same
mechanism when reminders were its only flagged feature). A browser without a
model-context interface keeps the no-op behavior below.

**Migration**: The app registers its tools when it mounts and retires them when
it unmounts. No vault content, preference, or tool depends on the gate.

## ADDED Requirements

### Requirement: The surface is registered while the app runs

The app SHALL register its tools with the browser's model-context interface
when it mounts, and SHALL retire them when it unmounts. Where the browser has
no model-context interface, the app SHALL register nothing and SHALL fail in no
visible way.

#### Scenario: The app registers its tools when it runs

- **GIVEN** the app loaded with a folder open
- **WHEN** an agent lists the page's tools
- **THEN** the surface's fixed set is registered and listable

#### Scenario: A browser without the interface is a no-op

- **GIVEN** a browser that has no model-context interface
- **WHEN** the app mounts
- **THEN** nothing registers and no error reaches the user
