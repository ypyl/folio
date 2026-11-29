# Proposal

## Why

A draft with unsaved edits always wins over the file (fix: an edit made
outside the app is not overwritten), so a debounced save from one tab
silently overwrites whatever another tab wrote to the same page. Nothing
in the app says it happened: the editing capability's own purpose is that
"nothing is lost silently", and this is the one loss it still hides.

## What Changes

- The save state gains a conflict signal: the status bar (and the compact
  app bar's status line) shows "Edited elsewhere" while the open page has
  unsaved edits and the file on disk no longer matches the text those
  edits started from.
- On the wide status bar that label is a control: activating it replaces
  the unsaved draft with the file's text, through the same re-seed path a
  clean draft already takes. Typing on keeps the local text; the signal
  clears once the draft's saved text matches the file again.
- The capability ships behind the experimental toggle, the agentTools
  shape: a `features.conflictSignal` build flag (off) plus the folder
  rail's switch, so the shipped build shows and does nothing until it is
  turned on.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `editing`: the status-bar save-state requirement gains the "Edited
  elsewhere" state and its take-the-disk-text control.

## Impact

- `src/components/saveLabel.ts`: one new label and input flag.
- `src/components/StatusBar.tsx`: the status text becomes a control while
  the conflict holds.
- `src/App.tsx`: detects the conflict from the live index, resolves it by
  re-seeding, gates it on the experimental switch.
- `src/features.ts`, `src/prerelease.ts` (unchanged): the flag and the
  switch already exist; the flag list and the rail popup gain one entry.
- `src/vault/trailing.ts`: an allocation-free comparison for "same page
  text", so the detector never copies the document on the typing path.
- ADRs: none new. The write stays last-write-wins and the index stays
  write-through (ADR-0004); the change only makes the existing rule
  visible.

## Non-goals

- No merge view and no diff UI: the control takes the file's text whole,
  the way the existing re-seed does.
- No watching: the existing focus and visibility refreshes stay the only
  detectors; no timer, no file observer.
- Only the open page is watched. A dirty draft on a page the user has
  navigated away from still saves as it does today.
- The compact app bar shows the label but carries no control; the wide
  status bar owns the action.
- No new save behavior: the write itself remains last-write-wins, and
  "keep mine" is still just typing.
