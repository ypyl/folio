# Spec Delta

## MODIFIED Requirements

### Requirement: The surface is a fixed set of named tools

The surface SHALL hold exactly these tools: `search_notes`, `read_note`,
`note_links`, `app_state`, `current_page`, `open_note`, `create_note`,
`edit_note`, `append_note`, `add_reminder`, `add_task`, and `tick_task`. Each
SHALL carry a name of at most 30 characters, a description of at most 500
characters, and a JSON Schema for its input with parameter descriptions of at
most 150 characters.

#### Scenario: Every tool is declared within its budgets

- **WHEN** the declarations are inspected
- **THEN** each tool's name, description, and parameter descriptions are within
  their limits and each carries an input schema

#### Scenario: An undeclared tool is not callable

- **WHEN** an agent calls a name the surface does not declare
- **THEN** the call fails and changes nothing

## ADDED Requirements

### Requirement: An agent can ask what the user has open

`current_page` SHALL answer with the page the user is looking at, as a name that
the surface's own page tools accept, with that page's path and kind. It SHALL
name today's journal day, and where nothing is open it SHALL say so and carry no
page. It SHALL change nothing, SHALL return no page text, and SHALL NOT expose
editor state such as the caret, the selection, or the scroll position.

#### Scenario: The open page is named as a tool argument

- **GIVEN** a folder open and a page open
- **WHEN** an agent calls `current_page`
- **THEN** the answer names that page, its path, its kind, and today's journal day

#### Scenario: The open journal day is a journal

- **GIVEN** a journal day open
- **WHEN** an agent calls `current_page`
- **THEN** the answer names it with kind `journal` and the name `read_note`
  resolves that same day

#### Scenario: A board is a board

- **GIVEN** a board open
- **WHEN** an agent calls `current_page`
- **THEN** the answer names its path with kind `board`

#### Scenario: Nothing is open

- **GIVEN** a folder open with no page open
- **WHEN** an agent calls `current_page`
- **THEN** the answer carries no page and still names today's journal day

#### Scenario: The answer carries no page text

- **WHEN** `current_page` is called on a page holding text
- **THEN** the answer holds the name, path, and kind, and none of the page's text
