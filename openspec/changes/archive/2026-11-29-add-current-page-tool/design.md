# Design

## Context

`AgentDeps` already carries everything the answer needs: `openPath` (the path
the app has open), `graph` (the index, whose pages hold `title` and `kind`, and
which knows a path is not a page at all), and `today`. `read_note` resolves
names through `resolveName`, so the answer's `name` must be a name that rule
accepts, not a path.

## Goals / Non-Goals

**Goals:** one action with no new collaborator, one declaration, and an answer
whose `name` a caller can hand straight to `read_note`.

**Non-Goals:** page text, editor state, and any change to `app_state`.

## Decisions

**D1: The name comes from the index, then from the path.** For a page the index
holds, `title` is the app's own name for it — the same string the sidebar and
the reference resolver use. For a path the index does not hold (a board, or a
file the scan skips), the name is derived by the same rule the index uses
(`stem`), and for a board by its board label. A board's kind is `board`, so a
caller is never invited to `read_note` a binary it cannot read.

**D2: Nothing open is a successful answer, not a refusal.** "Which page is
open?" has an answer — none — and a refusal would send a model looking for a
workaround. The answer keeps `today`, because the day is useful on its own: it
is what `add_task` and `read_note` take for the journal.

**D3: The answer is a pointer, capped by construction.** Four fields, no text.
A pointer plus one `read_note` is the same cost as reading the file directly,
and it keeps the surface's rule that a read returns one page at most.

**D4: `app_state` is left alone.** It reports a folder, and a path is the right
shape for "where the app is"; `current_page` reports a *name* because that is
what a tool call needs. Two shapes, two questions, one overlap, and no
requirement churn in a tool other surfaces already read.

## Keystroke budget

Nothing on the typing path. A call is two map lookups and one string operation;
nothing scales with the vault or the page. The declaration adds one
`registerTool` per gate-less mount, as the surface's eleven already do.
