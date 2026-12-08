# Proposal

## Why

Folio's trail already answers "which page was I on". It does not answer "where on
that page was I". Following a reference to another page and stepping Back lands
on the right page scrolled to its top, so the reader who was halfway down a long
page has to find their place again by memory. The trail is the half of returning
that is solved; the place is the half that is missing.

## What Changes

- The app remembers, per page path, the scroll offset the reader last left that
  page at.
- **Back and Forward restore that offset**: the entry a step lands on opens
  scrolled to where it was left. Forward gets the same treatment as Back, so a
  step in either direction is a return.
- A fresh navigation still opens at the top: a page row, a calendar day, a
  backlink, a search result, a reference badge, a board row, or the journal day
  the app opens by itself. Choosing a page means "show me this page", so the
  pane behaves as it does today.
- The memory is session-only and never written: nothing goes to the vault, to
  `localStorage`, or to any other browser storage, a reload starts with nothing
  remembered, and switching the active folder clears it along with the trail.
- The pane reports its offset as it scrolls without re-rendering, and applies a
  remembered offset only after the editor holds the page's content, so a restore
  never lands against a half-built document.
- The memory is bounded by the trail's cap, so it cannot grow past the set of
  places a session can step back to.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `history`: the requirement "Back and Forward controls move through the trail"
  gains the place each entry was left at: a step SHALL open the entry at the
  offset it was left at, while neither control adds an entry and nothing is
  written. The requirement "The trail is capped and lives only for the session"
  gains the same ceiling for the remembered places, and the requirement
  "Switching the active folder clears the trail" clears them with it.
- `editing`: the requirement "An open page keeps its place across a save" gains
  what happens when a page opens after a step: the pane SHALL open at the place
  the reader left it rather than at the top. Its "Switching pages scrolls to the
  top" scenario is scoped to a fresh navigation, so the two do not contradict.

## Non-goals

- Remembering a place for anything but a page in the editor pane: boards, the
  search results view, the print/presentation view, and the sidebar's Files and
  Journal listings keep their current behavior.
- Any place that outlives the session. No vault file, no `localStorage`, no
  IndexedDB, no service-worker state. A reload starts with no remembered places.
- Distinguishing the same page opened twice in the trail (Alpha, Beta, Alpha).
  The remembered place is keyed by page, so both Alpha entries share it.
- Restoring the caret, the selection, the fold state, or the undo history. The
  change is about the scroll offset alone.
- Restoring a place on a fresh navigation, or offering any control that says
  whether a remembered place exists.
- Touching the compact shell's layering: the editor stays mounted under the
  overlay views, so its offset is already preserved while they are up.
