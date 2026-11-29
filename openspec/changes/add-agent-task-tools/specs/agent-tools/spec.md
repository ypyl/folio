# Spec Delta

## Purpose

The tool surface an installed browser agent calls to act on the user's notes: what
exists, what it may touch, how a change reaches the open page and every other
page, what a result may contain, and how the experimental gate retires the whole
surface. It is the app's own seams with a name, a description, and a schema, not a
second interface over the folder.

## MODIFIED Requirements

### Requirement: The surface is a fixed set of named tools

The surface SHALL hold exactly these tools: `search_notes`, `read_note`,
`note_links`, `app_state`, `open_note`, `create_note`, `edit_note`,
`append_note`, `add_reminder`, `add_task`, and `tick_task`. Each SHALL carry a
name of at most 30 characters, a description of at most 500 characters, and a
JSON Schema for its input with parameter descriptions of at most 150 characters.

#### Scenario: Every tool is declared within its budgets

- **WHEN** the declarations are inspected
- **THEN** each tool's name, description, and parameter descriptions are within
  their limits and each carries an input schema

#### Scenario: An undeclared tool is not callable

- **WHEN** an agent calls a name the surface does not declare
- **THEN** the call fails and changes nothing

## ADDED Requirements

### Requirement: A task is added with the app's own marker

`add_task` SHALL append one task line at the end of the page, writing the task
marker itself so the line carries the grammar the app renders as a checkbox. The
caller SHALL supply the task's text without its marker, and the app SHALL refuse
text that is empty or spans more than one line. The change SHALL travel the
surface's write shapes — one editor transaction on the open page, the
write-through path on any other — and SHALL be recorded like every write.

#### Scenario: The appended line carries the marker the app writes

- **GIVEN** a page open in the editor
- **WHEN** an agent calls `add_task` with the page's name and the text `buy milk`
- **THEN** the page ends with the line `- [ ] buy milk`, the user's earlier
  typing is kept, and the save persists it

#### Scenario: A page that does not exist gains the task

- **GIVEN** a page the folder does not hold
- **WHEN** `add_task` is called with its name and a task's text
- **THEN** the page is created holding the task line, and the Files listing
  shows it without a reload

#### Scenario: Text that is not one line of content is refused

- **WHEN** `add_task` is called with text that is empty or contains a line break
- **THEN** nothing is written and the call reports the invalid task text

### Requirement: A task's marker is toggled by its text

`tick_task` SHALL find the task items whose text, after the marker, equals the
text the caller supplies, and SHALL write the opposite marker on the one that
matches, the way a checkbox press does. When the text matches no task item, or
more than one, the app SHALL change nothing and SHALL report which failure it
is. Only a line the editor would render as a checkbox counts as a task item.

#### Scenario: An unticked task becomes ticked

- **GIVEN** a page holding the line `- [ ] buy milk`
- **WHEN** an agent calls `tick_task` with the page's name and the text `buy milk`
- **THEN** the line reads `- [x] buy milk` and the record names the tool, the
  path, and one line changed

#### Scenario: A ticked task becomes unticked

- **GIVEN** a page holding the line `- [x] buy milk`
- **WHEN** `tick_task` is called with the page's name and the text `buy milk`
- **THEN** the line reads `- [ ] buy milk`

#### Scenario: A task that is not there fails and writes nothing

- **GIVEN** a page holding no task with the caller's text
- **WHEN** `tick_task` is called
- **THEN** nothing is written and the call reports that the task was not found

#### Scenario: The same task twice is refused

- **GIVEN** a page holding two task items with the same text
- **WHEN** `tick_task` is called with that text
- **THEN** nothing is written and the call reports that the text matches more
  than one task

#### Scenario: A marker in a code block is not a task

- **GIVEN** a page whose only task-shaped line sits inside a fenced code block
- **WHEN** `tick_task` is called with that line's text
- **THEN** nothing is written and the call reports that the task was not found
