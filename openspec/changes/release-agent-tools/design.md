# Design

## Context

The release-reminders change set the shape for retiring a flag and its switch:
delete the mechanism, keep the engine untouched, leave the history as the
restore point. Everything the gate guarded is behind one computed value
(`features.agentTools || prerelease`, App.tsx) read in exactly three places:
the registration effect, the activity record, and the status bar's props. The
switch itself is one rail slot with a popup (FolderRail), one preference hook
(`usePrerelease`), and one flag module (`features.ts`) with its parity test.

## Goals / Non-Goals

**Goals:**

- Registration that runs once per mount and retires on unmount, with the
  no-interface no-op kept.
- The smallest deletion the two retired modules allow; no behavior beyond the
  gate changes.

**Non-Goals:**

- No engine change: actions, tools, record, trace lines all stay.
- No preference cleanup, no migration of `folio.prerelease` values.

## Decisions

**D1: The registration effect loses its gate and keeps its controller.** The
effect registers on mount and returns the same `retire` teardown on unmount;
the abort controller and the defensive interface reader stay as they are
(`modelContext.ts` is untouched). A browser without the interface still
registers nothing, which is the no-op the spec keeps.

**D2: The record loses its gate argument, not its seam.** `useActivity` keeps
its session sink and its reset behavior and drops the `enabled` first argument;
`App` passes the entries and the row-opening handler to the status bar
unconditionally. The status bar's own props are unchanged, so its tests are
unchanged.

**D3: The rail's switch slot, popup, and styles go in one deletion.** The rail
keeps its layout: brand, search, add, entries, and the bottom group with exactly
one control. `prerelease`/`onTogglePrerelease`/`experimental` props and the
popup's anchor logic are deleted with the module they served
(`features.ts`, `prerelease.ts`, their tests).

**D4: The tests state the released behavior.** The integration suite's switch
block becomes: the record's control renders with no folder action; registration
happens on mount and retires on unmount. The e2e suites drop their switch flips
and assert the registered set directly; the diagnostics spec's switch
assertion goes. The fake model-context and the browser-side spec keep their
retire-on-abort coverage, which is now the only retirement path.

**D5: ADR-0036 is amended in place.** Its status line gains the release note,
and the "whole surface ships off" bullet is rewritten to say the surface ships
released with the record as the acceptance mechanism — the ADR-0003 pattern of
editing the record rather than rewriting history.

## Keystroke budget

Nothing changes on the typing path. Registration moves from gate-flip to mount,
so it still runs once, not per keystroke; the activity record keeps its cap;
the rail renders one control fewer. No cost scales with anything.

Measurement: the existing `actions` dispatch-count tests and the registration
effect's controller teardown are unchanged by this change's diff.
