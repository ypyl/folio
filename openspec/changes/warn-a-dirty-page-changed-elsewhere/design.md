# Design

## Context

The save state is already a derived fact: `DraftStore` holds each open page's
working text, its last written text (`saved`), and a status, and App renders
the label through `saveStateLabel` from that. An outside edit already
reaches the app as a graph change: the refresh on window focus and
visibility re-reads the folder, and the existing re-seed effect (App.tsx)
replaces a clean draft with the file's new text, while a dirty draft is
deliberately left alone. The gap is that the second half of that rule —
a dirty draft over a changed file — has no surface at all. See proposal.md
for why that matters.

The experimental toggle infrastructure is live: `features.ts` holds the
build flags, `usePrerelease` the app-level switch, and the folder rail's
popup lists every flag (`agentTools` is the one current entry).

## Goals / Non-Goals

**Goals:**

- Name the conflict on the surfaces that already name the save state.
- Resolve it with the re-seed path that already exists.
- Add nothing to the typing path.

**Non-Goals:**

- Merge, diff, three-way anything. The control takes the file's text whole.
- A detector beyond the existing focus/visibility refresh.
- A compact-bar control (the label shows there; the wide bar owns the action).

## Decisions

**Detection is derived, not stored.** The conflict is computed in App from
two strings the app already holds — the open draft's `saved` text and the
graph page's `content` — memoized on their identities. No new status in
`DraftStore`, no persisted state, nothing for a save or a refresh to keep
in step. A store status would have to be cleared on every save and scan
by hand; a derived fact cannot drift.

**The comparison never allocates.** `draft.saved` holds the raw typed text
and the graph holds the normalized file text (the terminal empty line, so
`withTrailingBlankLine` forms agree). Comparing the normalized forms by
building them copies the whole document; instead `trailing.ts` gains
`samePageText(a, b)`, which answers whether the two normalized forms are
equal without building either. It is unit-tested against the existing
`withTrailingBlankLine` so the two rules cannot disagree. The memo's deps
are identity-stable while the user types, so a keystroke never runs the
compare at all (AGENTS.md: the keystroke budget); it runs when a scan
publishes or a save lands, which is when the fact can change.

**Resolution reuses the re-seed.** Activating the label runs the same three
steps the clean-draft effect runs: `drafts.reseed` from the file's text,
and the `draftVersion`/`seedVersion` bumps that remount the pane on the new
seed. No new write path, no merge. The signal clears by itself the same
way: once a save lands, `saved` and the file agree again and the derived
fact is gone.

**Label precedence: the conflict replaces the plain "Unsaved changes"
only.** `saveStateLabel` answers "Edited elsewhere" when the draft is dirty
and the conflict holds. "Save failed" and "Saving…" keep their labels (a
failed save is the more actionable fact, a save in flight is transient),
and the folder phases (restoring, indexing) still outrank everything. A
page with no file cannot conflict: there is no disk text to differ from.

**The gate is the agentTools shape.** `features.conflictSignal` (build
flag, off) OR the prerelease switch, computed once in App and passed down
as a boolean. Gate off: neither surface receives the flag, so the label
and the control render nothing and the resolution handler is never handed
down. The flag list in `features.ts` and the rail popup gain one entry,
and the e2e flips the switch in the UI rather than rebuilding with the
env var (the add-agent-activity-log precedent).

## Risks / Trade-offs

- [A backgrounded tab warns only after the user returns to it] → The
  refresh is the detector; this matches the existing external-edit
  behavior, and a warning the user cannot see yet changes nothing.
- [Two rapid resolutions race: the user types while activating] → The
  control is one synchronous re-seed; a keystroke after it re-dirties the
  fresh draft, and the conflict then re-derives from the new saved text.
  Last activation wins, and no write is involved until the ordinary save.
- [A stale conflict after the other tab writes the same text back] →
  `samePageText` compares normalized forms, so a write-back that differs
  only in the terminal empty line reads as agreement.

## Migration Plan

None. The capability is additive, gated off in the shipped build, and
touches no stored format.
