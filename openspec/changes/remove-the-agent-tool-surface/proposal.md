# Proposal

## Why

The tool surface exists so an installed browser agent can act on the notes
through the app's own actions rather than by guessing at the DOM or writing files
blindly: a date-shaped name is a journal day, a reference is `#word`, a reminder
is a rule line, and a write has to pass the drafts, the saver, and the index
(ADR-0036). That gap is now closed from the other side. `skills/folio-vault`
teaches a coding agent the folder's rules — the layout, the reference forms, the
file shape, the reminder grammar — and ships a checker it runs before reporting
back, so an agent works the Markdown directly with file tools and needs nothing
from the running page.

What the surface costs is no longer matched by what it buys: a live write API in
any Chromium that has the origin trial, roughly 1,900 lines with its tests, a
status-bar control and panel, a probe extension, a sample extension, and three
end-to-end suites to keep green for a path no supported agent uses.

## What Changes

- The browser's model-context surface goes: the registration, the twelve tools,
  the actions behind them, and the test fake.
- The session record of what an agent did goes with it: nothing can produce an
  entry any more, so the status bar's `agent: n` disclosure and its "Agent
  activity" panel would sit there permanently empty.
- The editor seam only the actions used (`replaceMarkdown`) goes. `appendMarkdown`
  and `staticBlocks` stay: reminders and presentations use them.
- `devtools/webmcp-agent` (the probe) and `examples/folio-agent` (the sample
  extension) are deleted, as are the three e2e suites and the unit tests.
- The `agent-tools` and `agent-activity` capabilities are retired: their
  requirements are removed and their specs deleted. `diagnostics` loses the one
  sentence and one scenario that name an agent's attributed action.
- ADR-0036 is marked superseded by a new ADR-0038, which records the decision:
  an agent edits the Markdown through the skill, and the app exposes no tool
  surface.
- README's `## Agents` section and DESIGN.md's two agent passages are removed.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `diagnostics`: the requirement "The trace records the app's writes and
  failures" is replaced by "The trace records the app's writes, opens, and
  failures", which keeps every scope it had except the agent attribution: the
  sentence naming actions taken on the user's behalf and the scenario asserting
  it go, because the app performs no action on anyone's behalf.

### Removed Capabilities

- `agent-tools`: the whole surface — registration, the fixed tool set, the open
  and closed page write shapes, name resolution, stale matches, refusal of
  app-owned state, the reminder and task tools, result budgets, the record, and
  the tool hints.
- `agent-activity`: the record and the status bar's disclosure of it, with
  nothing left to record.

## Impact

- `src/agent/` (eleven files, tests included), `src/App.tsx` (the deps ref, the
  agent search, the registration effect, the activity hook, the bar prop),
  `src/components/StatusBar.tsx` and its stylesheet, `src/editor/editor.ts`,
  `src/editor/codemirror.ts`, `src/editor/fakeEditor.ts`,
  `src/components/EditorPane.tsx` (the `replaceMarkdown` handle method).
- Tests: `src/agent/*.test.*`, the agent describes in
  `src/App.integration.test.tsx` and `src/components/StatusBar.test.tsx`, and
  `tests/e2e/agent.spec.ts`, `agent-consumer.spec.ts`, `agent-browser.spec.ts`.
- Docs and records: `README.md`, `DESIGN.md`, `adr/0036-*.md`, `adr/README.md`,
  a new `adr/0038-*.md`.
- Deleted trees: `devtools/webmcp-agent/`, `examples/folio-agent/`.
- No vault content, no `.folio/` state, and no browser storage is affected: the
  surface read and wrote the same files the user does.

## Non-goals

- Reminders, presentations, the editor's command chords, the elsewhere-edit
  signal, the session trace, and the draft/save/index path all stay as they are.
- No replacement surface: no MCP server, no HTTP endpoint, no file watcher, no
  headless CLI. The skill and the folder are the interface.
- Nothing in `skills/folio-vault` changes, and no agent-facing instructions are
  added elsewhere.
- No migration of anything an agent wrote while the surface existed: those are
  ordinary app writes, already recorded in the trace and in the pages.
- The activity panel is not replaced by a smaller control, a setting, or a
  hidden route.
