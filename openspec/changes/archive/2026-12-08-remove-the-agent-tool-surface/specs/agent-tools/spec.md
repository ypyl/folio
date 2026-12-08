# Spec Delta

## REMOVED Requirements

### Requirement: The surface is registered while the app runs

The app SHALL register its tools with the browser's model-context interface
when it mounts, and SHALL retire them when it unmounts. Where the browser has
no model-context interface, the app SHALL register nothing and SHALL fail in no
visible way.

**Reason**: Nothing is exposed any more, so there is nothing to register with the browser’s model-context interface. Keeping a registration with no tools would claim a surface that does nothing.

**Migration**: The registration effect is gone with the interface it used. A browser with no model-context interface behaves as it did before the surface existed.

### Requirement: The surface is a fixed set of named tools

The surface SHALL hold exactly these tools: `search_notes`, `read_note`,
`note_links`, `app_state`, `current_page`, `open_note`, `create_note`,
`edit_note`, `append_note`, `add_reminder`, `add_task`, and `tick_task`. Each
SHALL carry a name of at most 30
characters, a description of at most 500 characters, and a JSON Schema for its
input with parameter descriptions of at most 150 characters.

**Reason**: The twelve tools are the feature. An agent works the folder with file tools and `skills/folio-vault`, which teaches the same conventions the tools enforced.

**Migration**: Callers that listed the tools now find none; no vault content, no `.folio/` file, and no browser storage depended on any of them.

### Requirement: An agent can ask what the user has open

`current_page` SHALL answer with the page the user is looking at, as a name that
the surface's own page tools accept, with that page's path and kind. It SHALL
name today's journal day, and where nothing is open it SHALL say so and carry no
page. It SHALL change nothing, SHALL return no page text, and SHALL NOT expose
editor state such as the caret, the selection, or the scroll position.

**Reason**: `current_page` was a reader for a surface that no longer exists; nothing in the app asks what page is open except the app itself.

**Migration**: None: the open page is still what the editor shows and the sidebar marks.

### Requirement: A change to the open page lands as one editor transaction

When a write tool targets the page that is open, the app SHALL apply the change to
the live document as one editor transaction: the user's typing SHALL be preserved,
the caret SHALL NOT move to another position, the change SHALL be one step of the
editor's own history, and it SHALL reach the page's draft and the debounced save
as a keystroke would. The app SHALL NOT replace the whole document and SHALL NOT
write the file directly.

**Reason**: No caller applies a change to the live document. The seam that carried it (`replaceMarkdown`) is deleted with the actions.

**Migration**: The editor keeps `appendMarkdown` for the reminder write and `staticBlocks` for presentations, so the user’s own paths are unchanged.

### Requirement: A change to any other page goes through the app's write path

When a write tool targets a page that is not open, the app SHALL write it through
its own write-through path, so the Files listing, the page's backlinks, and the
search corpus reflect the change before the tool returns. The app SHALL NOT write
the file without updating what it derives from it.

**Reason**: No surface writes another page. The user’s own save path, the drafts, and the index are untouched by this change.

**Migration**: None: a page is written by the user’s edit exactly as before.

### Requirement: A page name resolves by the app's naming rule

Where a tool takes a page name, the app SHALL resolve it by its own rule: a name
that is a valid calendar date SHALL resolve to that journal day, and any other name
SHALL resolve to the page of that name, existing or not. A tool SHALL NOT accept a
page path built by the caller in place of a name.

**Reason**: No tool takes a page name any more. The rule itself still governs references, search, the sidebar, and the calendar (ADR-0019, ADR-0012).

**Migration**: None: nothing in the app resolved names through the surface.

### Requirement: A stale match fails and writes nothing

`edit_note` SHALL replace an exact string the caller supplies. When that string is
not present in the page's current text, the app SHALL change nothing and SHALL
report the failure so the caller can read the page again. The app SHALL NOT fall
back to replacing the whole page, approximating the match, or writing a partial
change.

**Reason**: The exact-match edit existed only to make `edit_note` safe against a page that changed under the caller, and both are gone.

**Migration**: None: file tools read and write the file they just read, which is the same guarantee one step earlier.

### Requirement: The text tools refuse app-owned state and non-Markdown files

The text tools SHALL refuse a path inside the app-owned `.folio/` directory, whose
files have writers of their own, and a path that is not Markdown, because a board
is a board file and any other vault file is not a page. Nothing in the surface
SHALL remove, rename, or move a file.

**Reason**: No tool took a path to refuse. The refusal was the surface’s own guard, not a rule the app needs elsewhere.

**Migration**: `.folio/` keeps its own writers and nothing else writes it; a board file is still a board, not a page.

### Requirement: A reminder is written through the app's rule writer

`add_reminder` SHALL add a rule by re-rendering the app's reminder file from its
parsed rules and writing it through the app's own writer, so the file keeps its
header, its canonical reference form, and its rule order. The tool SHALL NOT edit
that file's text directly.

**Reason**: Reminders are untouched by this change; only the tool that called the rule writer goes.

**Migration**: Rules already in `.folio/reminders.md` stay in effect, with the day menu, the badge, and the write on open unchanged (ADR-0031, ADR-0032).

### Requirement: Results are summaries and reads are capped

A write tool's result SHALL be the path it touched and the lines added and
removed; it SHALL NOT return the page's new text. A read tool SHALL return one
page at most, a window of its lines, and search results capped at a small fixed
number of rows. No tool SHALL return the whole vault.

**Reason**: No result is returned to anyone, so there is no shape or budget to hold.

**Migration**: None.

### Requirement: Every write is recorded as an action taken on the user's behalf

A write tool SHALL record its action in the session's activity record, naming the
tool, the path, and the counts, on the same path a surface's action takes.

**Reason**: The record is removed with the surface (the `agent-activity` capability), because nothing performs actions on the user’s behalf.

**Migration**: The session trace still records every write the app makes, as its own write (ADR-0035).

### Requirement: A task is added with the app's own marker

`add_task` SHALL append one task line at the end of the page, writing the task
marker itself so the line carries the grammar the app renders as a checkbox. The
caller SHALL supply the task's text without its marker, and the app SHALL
refuse text that is empty or spans more than one line. The change SHALL travel
the surface's write shapes — one editor transaction on the open page, the
write-through path on any other — and SHALL be recorded like every write.

**Reason**: No tool appends a task line. A task marker is still the app’s grammar, whoever writes it (ADR-0033).

**Migration**: Task lines written by a person, or by an agent working the file directly, render as checkboxes exactly as before.

### Requirement: A task's marker is toggled by its text

`tick_task` SHALL find the task items whose text, after the marker, equals the
text the caller supplies, and SHALL write the opposite marker on the one that
matches, the way a checkbox press does. When the text matches no task item, or
more than one, the app SHALL change nothing and SHALL report which failure it
is. Only a line the editor would render as a checkbox counts as a task item.

**Reason**: No tool toggles a marker; the checkbox in the page is the only way to tick a task, as it was before the surface.

**Migration**: None.

### Requirement: The tools declare their hints

Every read tool SHALL declare that it changes nothing, every write tool that its
result is consequential, and every tool whose result contains note text that the
text is untrusted. The hints SHALL be annotations on the declaration, and the app
SHALL NOT present them as an enforcement of anything.

**Reason**: There are no declarations left to annotate.

**Migration**: None.
