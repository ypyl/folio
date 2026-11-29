# Design

## Context

See proposal.md - Why. The pieces that shape the approach:

- `features.conflictSignal` (from `VITE_CONFLICT_SIGNAL`) is read once, in
  App's `conflictSignalEnabled = features.conflictSignal || prerelease`, and
  the value is handed to two surfaces: the wide `StatusBar`'s
  `conflicted`/`onTakeDisk` props and the compact line's `conflicted` input to
  `saveStateLabel`. With the gate gone, both read the derived fact directly.
- The detection is already off the typing path: the memo keys on the draft's
  saved text and the index's page content, identities a keystroke does not
  change, and `samePageText` answers without copying the document. Removing
  the gate removes a boolean AND from the same expression; nothing else
  moves.
- `experimentalFeatures` and `features` are kept equal by
  `features.test.ts`, and the rail's popup renders from
  `experimentalFeatures`, so removing one entry removes the popup row with
  it.
- The agent's tools stay gated (`features.agentTools || prerelease`), so
  prerelease mode, its preference, its rail control, and its spec all stay.

## Goals / Non-Goals

**Goals:**

- Promote the capability with no behavioural change at all: the same label,
  the same precedence, the same control, the same self-clearing rule.
- Leave no gate, no flag, and no `flag || switch` that can only ever be on.

**Non-Goals:**

- No new surface, no new copy, no change to when the refresh runs.
- No promotion of the agent's tools: the switch and its popup keep meaning
  exactly the one capability they still gate.

## Decisions

**The gate-off tests are deleted, not inverted.** The integration case that
asserted silence while the gate is off named a behaviour the release removes;
there is no "off" left to assert, so the case goes with the flag. The e2e
case keeps its whole flow and drops only the switch flip, so the run exercises
the shipped build a user gets.

**The compact line follows by construction.** It reads the same
`saveStateLabel` call with the same `conflicted` input, so removing the AND
from the one place App computes the flag serves both surfaces; no second
gate to find.

**README gains one bullet, no section.** The warning is one sentence of
behaviour on a surface the docs already describe (the status bar's save
state); it does not need its own section the way diagrams did.

## Risks / Trade-offs

- [A user who wanted the old silence cannot get it back] → The label replaces
  "Unsaved changes" only while the conflict is real, and taking the file's
  text is one press; there is no configuration to want.
- [The popup loses a row mid-session for a user who had the switch on] → The
  switch still reports its state and still gates the agent's tools; only the
  description of a capability that no longer needs it leaves the list.

## Migration Plan

None. The capability is additive and the build flag never reached a released
default.
