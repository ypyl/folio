# Design

## Context

See `proposal.md` for why. What this removes and what it leans on:

- The surface is three modules: `src/agent/modelContext.ts` registers a fixed
  list with `document.modelContext`, `src/agent/tools.ts` declares the twelve
  tools, and `src/agent/actions.ts` performs them — through the editor on the
  open page, through the write-through path on any other (ADR-0036).
- `src/agent/activity.ts` and `useActivity.ts` hold the session record, which
  `StatusBar` renders as the `agent: n` disclosure and its panel.
- `App` owns the wiring: the deps ref, the agent search over the index, the
  registration effect, the activity hook, and the bar prop.
- The editor seam the actions use is `replaceMarkdown`. `appendMarkdown`
  (reminders) and `staticBlocks` (presentations) have other callers.
- The two harnesses are `devtools/webmcp-agent` (a probe) and
  `examples/folio-agent` (a sample extension with a smoke test).
- `skills/folio-vault` teaches an agent the folder's rules and ships a checker,
  so nothing here is the only place that knowledge lives.

## Goals / Non-Goals

**Goals:**

- No agent code, no agent surface, and no status-bar control that can only be
  empty.
- A regression guard: the app registers nothing even where the browser offers
  the interface.
- The decision recorded where the original one is, so reviving it is deliberate.

**Non-Goals:**

- Any replacement surface or protocol, any CLI, any watcher.
- Changing the editor's remaining seams, the trace, reminders, or
  presentations.

## Decisions

### D1: Delete the surface rather than flag it off

The surface's flag already retired (`release-agent-tools`), so gating it again
means restoring retired infrastructure to hide code that is about to be
deleted — and a hidden surface still has to compile, test, and be kept honest
against the app's actions. The skill is the interface now, and the folder is the
contract; code that duplicates it in the app is the thing to drop.

### D2: The record goes with the surface, not before it

Nothing but a tool call can produce an entry, so the record would keep a
disclosure that always reads `agent: 0` and a panel that always says "No agent
actions this session". A control claiming to show an agent's work, permanently
empty, is worse than no control. The app's own writes are still reviewed where
they always were: the session trace, whose requirement keeps every write, its
path, its size, and its failure (ADR-0035).

### D3: The agent-only editor seam goes too

`replaceMarkdown` exists for `edit_note`'s exact-match replace; with the actions
gone it has no caller, and an `EditorAdapter` method nobody calls is a promise to
keep it working. `appendMarkdown` and `staticBlocks` stay because reminders and
presentations call them. The removal is mechanical: the interface, the CodeMirror
implementation, the fake, the pane's handle, and App's two lambdas.

### D4: The harnesses are deleted, not archived in place

A probe or a sample extension that calls a surface the app no longer has fails on
first use and teaches a path that no longer works. `examples/folio-agent` and
`devtools/webmcp-agent` go with the code, and git history is where they live if
someone wants the shape back.

### D5: ADR-0036 is superseded, not edited away

The ADR log keeps decisions and their supersessions (ADR-0008, 0014, 0017, 0018,
0026, 0031 all read "Superseded by …"). ADR-0038 records the new decision — an
agent edits the Markdown with file tools under the skill's rules, and the app
exposes no tool surface — and names the one fact that changed: the convention gap
ADR-0036 was built to close is now closed by the skill and its checker, so the
surface's cost no longer buys anything. The trace's own attribution requirement
is narrowed to the app's own writes in the same change.

### D6: One test guards the absence

The removal should fail loudly if the surface comes back by accident, so an
integration test stubs `document.modelContext` with a recorder, mounts the app's
shell, opens a folder, and asserts nothing registered. The status bar's
disclosure gets the mirror check: with a page open, the bar's trailing edge holds
the version badge and no `agent:` control. Both tests stay after the surface is
gone, which is the point.

### D7: Nothing here touches the typing budget

The change removes one effect (the registration), one ref write per render (the
deps), one memo (the agent search), and one component's rows. It adds no work to
the keystroke path; a keystroke's pass over the open document is unchanged.

## Risks / Trade-offs

- **An installed agent or extension that called the tools stops working** → the
  sample extension is deleted with it and the migration note in the retired
  requirements points at the skill; nothing in a vault depended on the surface.
- **Losing the smoke harness** → the skill's checker covers what the harness
  checked about the vault's rules, and the app's own e2e suite still covers the
  writes the tools could trigger.
- **Reviving the surface later costs the deleted code** → it lives in git and in
  the archive, and ADR-0038 states what would have to change again to bring it
  back, so the revival is a decision rather than a copy.
- **`document.modelContext` stays in the browser and the app ignores it** → that
  is the intent: a browser feature the app does not use needs no handling, and
  the guard test pins it.
