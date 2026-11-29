# Proposal

## Why

The tool surface's reason to exist is the app's own conventions: an agent that
writes them itself produces text the app silently ignores (ADR-0036). A task
marker is exactly such a convention. ADR-0033 settled that a GFM task item's
marker is a checkbox, valid only when it starts the item's content and is
followed by whitespace — a grammar the editor's parser knows and a calling model
does not. Today an agent asked to "add buy milk to today" or "tick off the rent"
has one way to do it: compose the `- [ ]` line itself through `append_note`, or
read the page, find the exact line, and replace it through `edit_note`. Both
leave the marker to the caller, which is the guessing failure the surface exists
to remove, and both cost a read the app could do in one action.

## What Changes

- **Two new tools join the surface: `add_task` and `tick_task`.** Both write
  through the surface's existing shapes — one editor transaction on the open
  page, the write-through path on any other — and both land in the activity
  record with the tool's name, the path, and the counts.
- **`add_task` appends one task line whose marker the app writes.** The caller
  supplies a page name and the task's text, without its marker; the app appends
  `- [ ] <text>` at the end of the page, keeping the terminal empty line. Text
  that is empty or spans lines is refused, because the tool adds one line, not a
  body.
- **`tick_task` toggles one task item's marker by its text.** The caller supplies
  a page name and the task's text exactly as it appears after the marker; the app
  finds the one task item that matches, at any indent, and writes the opposite
  marker, the way a checkbox press does (ADR-0033). A text that matches no task
  item or more than one changes nothing and reports which failure, in the
  surface's typed-refusal style.
- **The fixed set moves from nine tools to eleven.** The browser-side check
  that pins the registered names keeps the surface's membership honest.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `agent-tools`: the fixed set of named tools gains `add_task` and `tick_task`;
  a new requirement covers the task line the app writes itself, and one covers
  the toggle by matched text with its not-found and ambiguous refusals.

## Impact

- `src/agent/actions.ts`: two actions (`add`, `tick`) composing the existing
  deps — `appendOpen`/`savePage` for `add_task`, `replaceOpen`/`savePage` for
  `tick_task` — each recording through the existing sink.
- `src/agent/tools.ts`: two declarations within the existing budgets, both with
  `consequentialHint`.
- `tests/e2e/agent-browser.spec.ts`: the pinned registered-name list moves to
  eleven.
- No new module, no editor change, no storage change, no UI change beyond the
  record the actions already feed. ADR-0033 needs no amendment: the tools adopt
  its grammar, they do not change it.

## Non-goals

- No `rename_note` or any tool that removes, renames, or moves a file: the
  surface's worst case stays "bad text" (ADR-0030, ADR-0036).
- No task model: no index of tasks, no counts, no Tasks page, no `list_tasks`
  tool (ADR-0033 refused an app-level task model; `search_notes` finds a task's
  page the way it finds any text).
- No task state as an input: `tick_task` toggles the marker it finds, and does
  not take a done/undone parameter the caller could disagree with.
- No insertion point for `add_task` beyond the end of the page: where a task
  belongs inside a list is a judgment the caller makes through `edit_note`.
