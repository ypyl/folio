# Proposal

## Why

An agent has no way to answer "summarize this page". The surface carries
`app_state`, whose `open_page` is a vault path, and `read_note`, whose input is
a page *name* — so a model that wants the page the user is looking at has to
guess the name from a path, and in practice it guesses wrong: asked to summarize
the open page, it read today's journal instead, because "today" was the only
name it had. The screen and the answer disagreed, which is the worst failure
the surface can produce.

The app knows both facts — which path is open, and the name that path answers to
— so the surface should state them together, in the vocabulary its other tools
already take.

## What Changes

- **A twelfth tool, `current_page`, answers what the user has open right now.**
  It returns the page's name (exactly what `read_note` accepts), its path, its
  kind (journal, page, or board), and today's journal day; with nothing open it
  says so, and carries no page at all. It changes nothing.
- **The fixed set moves from eleven tools to twelve**, and the pinned lists with
  it.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `agent-tools`: the fixed set of named tools gains `current_page`, and a new
  requirement states what it answers and what it must not carry.

## Impact

- `src/agent/actions.ts`: a `current` action reading the deps it already has
  (`openPath`, `graph`, `today`).
- `src/agent/tools.ts`: one read-only declaration within the budgets.
- Pinned counts and name lists: `tools.test.ts`, `modelContext.test.ts`,
  `App.integration.test.tsx`, the two agent e2e specs, and the extension's smoke
  expectation.
- No app behavior beyond the surface changes: no UI, no storage, no editor path.
  ADR-0036 and ADR-0033 need no amendment.

## Non-goals

- No page text in the answer: reading is `read_note`'s job, and a pointer that
  carried the page would double the read cost and the result budget.
- No viewport, selection, caret, or scroll position: the surface has never
  exposed editor state, and "what the user is looking at" is the page, not the
  pixel.
- No change to `app_state`: it still reports the folder, the open path, today,
  and the due count. `current_page` is the name-shaped answer; the two overlap
  in one field and differ in what a caller can do with it.
