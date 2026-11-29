# agent-tools Specification

## Purpose
The tool surface an installed browser agent calls to act on the user's notes: what
exists, what it may touch, how a change reaches the open page and every other
page, and what a result may contain. It is the app's own seams with a name, a
description, and a schema, not a second interface over the folder.

## Requirements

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

### Requirement: The surface is a fixed set of named tools

The surface SHALL hold exactly these tools: `search_notes`, `read_note`,
`note_links`, `app_state`, `current_page`, `open_note`, `create_note`,
`edit_note`, `append_note`, `add_reminder`, `add_task`, and `tick_task`. Each
SHALL carry a name of at most 30
characters, a description of at most 500 characters, and a JSON Schema for its
input with parameter descriptions of at most 150 characters.

#### Scenario: Every tool is declared within its budgets

- **WHEN** the declarations are inspected
- **THEN** each tool's name, description, and parameter descriptions are within
  their limits and each carries an input schema

#### Scenario: An undeclared tool is not callable

- **WHEN** an agent calls a name the surface does not declare
- **THEN** the call fails and changes nothing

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

### Requirement: A change to the open page lands as one editor transaction

When a write tool targets the page that is open, the app SHALL apply the change to
the live document as one editor transaction: the user's typing SHALL be preserved,
the caret SHALL NOT move to another position, the change SHALL be one step of the
editor's own history, and it SHALL reach the page's draft and the debounced save
as a keystroke would. The app SHALL NOT replace the whole document and SHALL NOT
write the file directly.

#### Scenario: The change merges with what the user typed

- **GIVEN** an open page the user has typed into
- **WHEN** a write tool changes a different part of that page
- **THEN** the agent's text and the user's typing are both in the document

#### Scenario: The agent's change undoes like an edit

- **GIVEN** an open page a write tool just changed
- **WHEN** the user presses `Mod-z`
- **THEN** the agent's change is undone and the user's earlier typing is kept

#### Scenario: The caret stays where the user left it

- **GIVEN** the caret in the middle of an open page
- **WHEN** a write tool changes text before the caret
- **THEN** the caret stays with the text it was in

#### Scenario: The open page reaches the save

- **GIVEN** an open page a write tool just changed
- **WHEN** the save delay passes
- **THEN** the file holds the merged text and the status bar reports it saved

### Requirement: A change to any other page goes through the app's write path

When a write tool targets a page that is not open, the app SHALL write it through
its own write-through path, so the Files listing, the page's backlinks, and the
search corpus reflect the change before the tool returns. The app SHALL NOT write
the file without updating what it derives from it.

#### Scenario: The listing and the backlinks are true after the call

- **GIVEN** a page that is not open and another page that references it
- **WHEN** a write tool appends a line to it
- **THEN** the Files listing shows its new size order and the referencing page's
  backlink row is present, without a reload

#### Scenario: The next call sees the last one's write

- **GIVEN** a write tool that created a page
- **WHEN** the next call reads that page
- **THEN** it reads the text the first call wrote

### Requirement: A page name resolves by the app's naming rule

Where a tool takes a page name, the app SHALL resolve it by its own rule: a name
that is a valid calendar date SHALL resolve to that journal day, and any other name
SHALL resolve to the page of that name, existing or not. A tool SHALL NOT accept a
page path built by the caller in place of a name.

#### Scenario: A date name resolves to the journal day

- **WHEN** a tool is called with a name that is a calendar date
- **THEN** the change targets that date's journal day file

#### Scenario: A plain name resolves to its page

- **WHEN** a tool is called with a name that is not a calendar date
- **THEN** the change targets that page, creating its file if it has none

### Requirement: A stale match fails and writes nothing

`edit_note` SHALL replace an exact string the caller supplies. When that string is
not present in the page's current text, the app SHALL change nothing and SHALL
report the failure so the caller can read the page again. The app SHALL NOT fall
back to replacing the whole page, approximating the match, or writing a partial
change.

#### Scenario: A match that moved fails

- **GIVEN** a page whose text changed since the caller read it
- **WHEN** the caller's string no longer matches
- **THEN** nothing is written and the call reports that the text was not found

#### Scenario: A match present twice is refused

- **GIVEN** a page where the caller's string occurs more than once
- **WHEN** the caller supplies it
- **THEN** nothing is written and the call reports that the match is ambiguous

### Requirement: The text tools refuse app-owned state and non-Markdown files

The text tools SHALL refuse a path inside the app-owned `.folio/` directory, whose
files have writers of their own, and a path that is not Markdown, because a board
is a board file and any other vault file is not a page. Nothing in the surface
SHALL remove, rename, or move a file.

#### Scenario: A state file is refused

- **WHEN** a text tool is called with a path under `.folio/`
- **THEN** nothing is written and the call reports that the path is refused

#### Scenario: A non-Markdown file is refused

- **WHEN** a text tool is called with a path that is not Markdown
- **THEN** nothing is written and the call reports that the path is refused

### Requirement: A reminder is written through the app's rule writer

`add_reminder` SHALL add a rule by re-rendering the app's reminder file from its
parsed rules and writing it through the app's own writer, so the file keeps its
header, its canonical reference form, and its rule order. The tool SHALL NOT edit
that file's text directly.

#### Scenario: The rule file keeps its canonical form

- **GIVEN** a folder with at least one reminder rule
- **WHEN** `add_reminder` adds another
- **THEN** the file holds its header, the earlier rules in order, and the new rule
  in the canonical form

#### Scenario: An invalid rule is refused

- **WHEN** `add_reminder` is called with a recurrence the app does not know or a
  day that is not a calendar day
- **THEN** nothing is written and the call reports the invalid rule

### Requirement: Results are summaries and reads are capped

A write tool's result SHALL be the path it touched and the lines added and
removed; it SHALL NOT return the page's new text. A read tool SHALL return one
page at most, a window of its lines, and search results capped at a small fixed
number of rows. No tool SHALL return the whole vault.

#### Scenario: A write returns counts, not the page

- **GIVEN** a write that replaced three lines
- **WHEN** the call returns
- **THEN** its result names the path and the added and removed counts, and holds
  none of the page's text

#### Scenario: No tool lists the vault

- **WHEN** the surface's tools are inspected
- **THEN** none of them returns the vault's pages or files as a set

### Requirement: Every write is recorded as an action taken on the user's behalf

A write tool SHALL record its action in the session's activity record, naming the
tool, the path, and the counts, on the same path a surface's action takes.

#### Scenario: A tool's write appears in the record

- **GIVEN** the gate on and the activity surface available
- **WHEN** a write tool changes a page
- **THEN** the record gains an entry naming that tool and that page's path

### Requirement: A task is added with the app's own marker

`add_task` SHALL append one task line at the end of the page, writing the task
marker itself so the line carries the grammar the app renders as a checkbox. The
caller SHALL supply the task's text without its marker, and the app SHALL
refuse text that is empty or spans more than one line. The change SHALL travel
the surface's write shapes — one editor transaction on the open page, the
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

### Requirement: The tools declare their hints

Every read tool SHALL declare that it changes nothing, every write tool that its
result is consequential, and every tool whose result contains note text that the
text is untrusted. The hints SHALL be annotations on the declaration, and the app
SHALL NOT present them as an enforcement of anything.

#### Scenario: A note-text result is marked untrusted

- **WHEN** the declarations are inspected
- **THEN** every tool returning note text carries the untrusted-content hint, and
  every write carries the consequential hint
