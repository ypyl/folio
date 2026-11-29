# Design

## Context

The surface's engine is settled (`add-webmcp-tools`, ADR-0036): `actions.ts`
holds one action per tool against passed collaborators, `tools.ts` holds the
declarations, and the gate retires the whole registration. The task grammar is
settled too (ADR-0033): a marker renders as a checkbox only when it starts a
list item's content and is followed by whitespace, and a press writes the
opposite marker in one edit. What the two new tools add is the same thing every
tool adds: a convention moved from the caller's guess into the app's own action.

## Goals / Non-Goals

**Goals:**

- Two actions that compose the existing deps and record through the existing
  sink, with no new collaborator, no new module, and no editor change.
- Marker states that match ADR-0033: the app writes `- [ ]` and `- [x]`, and the
  toggle is the opposite of what it found, the way a press behaves.

**Non-Goals:**

- No task search, no task listing, no done/undone parameter (the proposal's
  Non-goals hold).

## Decisions

**D1: `add_task` is `append` with the marker owned by the app.** The action
appends `- [ ] ` plus the caller's text at the end of the page through the
existing write shapes: `appendOpen` on the open page, `savePage` on any other,
both keeping the terminal empty line (`joined`). It refuses text that is empty
or contains a line break — the tool adds one task line, not a body — with the
existing `invalid` refusal. The caller never sees or writes a marker.

**D2: `tick_task` matches a task item's text and toggles the marker it finds.**
The action reads the page's current text (`currentText`), scans it line by line
for task items — optional indent, a bullet, a marker of `[ ]`, `[x]`, or `[X]`
followed by whitespace, then content (the ADR-0033 grammar) — and compares the
content to the caller's text exactly. One match toggles the marker to its
opposite state, writing `[x]` for `[ ]` and `[ ]` for either checked form. No
match is the existing `not-found` refusal; more than one is the existing
`ambiguous` one. A line inside a fenced code block is skipped, because the
editor's parser does not render it as a checkbox and the surface must not tick
what the app does not show as a task.

**D3: The toggle reuses the write shapes, not a new editor path.** On the open
page the action replaces the matched line through `replaceOpen` — the same
one-transaction, caret-keeping, Mod-z-undoing path `edit_note` uses — and a
`replaceOpen` miss after a successful scan is the race the caller retries from a
fresh read. On a closed page the action replaces the matched line by its line
number in the text it just read and writes through `savePage`, so the match and
the mutation read the same snapshot.

**D4: The record counts what a task change is.** `add_task` records one line
added; `tick_task` records one line added and one removed — a marker toggle
replaces the line it sits on. Both go through the same `record` sink every
write uses, so the disclosure and the trace need no change.

**D5: The declarations stay in budget and hint honestly.** `add_task` is
consequential; `tick_task` is consequential too, and neither returns note text.
The descriptions state the grammar the caller needs: the text comes without its
marker, and the match is exact against the text after it.

Alternatives rejected: a done/undone parameter on `tick_task` (the caller can
disagree with the page, and the toggle is the app's own checkbox behavior); a
contains-match instead of exact (a model's paraphrase would tick the wrong
task); and a `list_tasks` tool (ADR-0033 refused a task model, and `search_notes`
already finds a task's page).

## Keystroke budget

Nothing new on the typing path. A tool call is an event handler; `add_task`
costs one page read at most and one write; `tick_task` costs one page read, one
line scan of the page's own text, and one dispatch or write. The scan is
linear in the target page's lines, not the vault's, and runs only inside a
call. Registration costs eleven `registerTool` calls once per gate flip.

Measurement: the `actions` tests pin that `tick_task` on the open page performs
one `replaceOpen` and no storage write, that a closed-page tick performs one
`savePage` of the line-replaced text, and that both record through the sink.
