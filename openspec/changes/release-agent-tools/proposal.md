# Proposal

## Why

The agent surface is complete and behind its gate: eleven tools over the app's
own actions, the activity record that names what an agent did, the status bar's
disclosure onto it, and an e2e that has called the tools from a real browser
extension through the browser's own interface. The gate was set because the
shape was new, not because anything was missing — and the same release review
`release-reminders` made applies verbatim: with agent tools the only flagged
capability, the rail's experimental switch switches exactly one thing, and a
visible toggle that names an "experimental" capability that is in fact the app's
shipped agent surface has become a lie.

Releasing is safe where the interface is absent: a browser without a
model-context interface is already a no-op (the reader is defensive), so a
stable Chrome without the origin trial registers nothing and fails in no
visible way — the surface turns on only where the browser can carry it.

## What Changes

- **The surface ships in every build.** The `agentTools` build flag, the
  `VITE_AGENT_TOOLS` environment variable, and the `prerelease OR flag` gate go.
  The app registers its tools whenever it runs, and retires them when it
  unmounts; nothing else about the actions, the record, or the registration
  changes.
- **Prerelease mode retires.** Its preference (`folio.prerelease`), its rail
  control, its popup, its module, and its spec go; with no flagged capability
  left it cannot change anything. The mechanism stays in the history
  (`add-prerelease-mode`, `explain-the-experimental-switch`) for the next
  capability that needs previewing.
- **The record loses its gate clauses.** The status bar's activity control
  renders whenever the shell does, entries record unconditionally, and the
  gate-off requirements in `agent-tools` and `agent-activity` are removed.
- **ADR-0036 gains a release note.** The "whole surface ships off" decision is
  amended in place, the way ADR-0003's delete clause was: the record stays the
  acceptance mechanism, and only the gate is gone.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `agent-tools`: the gate requirement is replaced by unconditional
  registration with the no-interface no-op kept; the fixed set, the write
  shapes, and every other requirement are untouched.
- `agent-activity`: the gate-off requirement is removed, and the gate mentions
  in two requirements' scenarios go with it.
- `workspace`: the rail's bottom-group requirement loses its experimental-switch
  slot and its switch scenarios.

### Removed Capabilities

- `prerelease`: the mode, its flag module, its rail control, and its
  preference. (`release-reminders` removed the same capability once before; the
  restored copy goes the same way.)

## Impact

- Deleted: `src/features.ts`, `src/features.test.ts`, `src/prerelease.ts`,
  `src/prerelease.test.ts`.
- `src/App.tsx`: the registration effect becomes unconditional, the activity
  record loses its gate argument, the rail and status bar lose their
  gate-conditional props.
- `src/components/FolderRail.tsx`: the switch slot, its popup, their styles,
  and the `prerelease`/`onTogglePrerelease`/`experimental` props go.
- `src/agent/useActivity.ts`: the `enabled` argument goes.
- Tests: the App integration suite's switch block becomes gate-free
  registration/retirement tests; the e2e suites lose their switch flips and
  the diagnostics spec's switch assertion.
- ADR-0036: status-line amendment.

## Non-goals

- No new tool, no action change, no record change: the engine is untouched.
- No removal of the model-context reader's defensiveness: a browser without the
  interface still registers nothing and shows no error.
- No cleanup of a leftover `folio.prerelease` browser value: unread is
  harmless, the way `release-reminders` left it.
- No replacement preference surface: the app keeps no settings store, and a
  switch that gates nothing is worse than no switch.
