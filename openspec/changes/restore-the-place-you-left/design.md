# Design

## Context

See `proposal.md` for why. The pieces this builds on:

- The session trail (`src/history.ts`) is pure data: `entries` plus a `cursor`,
  held in `App`'s state and changed once per navigation. `handleBack` and
  `handleForward` set `stepped` before moving the cursor, and the recording
  effect consumes it, so App already knows which open was a step.
- The pane is keyed by `paneKey` (`path#seedVersion`), so every open mounts a
  fresh editor; `EditorPane` resets `paneRef.scrollTop` on a path change and
  applies the content in its mount effect (`adapter.setContent(...)`), which
  resolves before `onReady` fires.
- `.cm-scroller` is `overflow: visible` and the pane is the scroll container
  (`src/editor/codemirror.ts`, `EditorPane.module.css`), so the offset to
  remember is a plain `scrollTop` on the pane.
- Nothing derived is written anywhere (ADR-0001, ADR-0004); the trail's own
  rule is that it lives in memory for the session only.

## Goals / Non-Goals

**Goals:**

- A step along the trail opens the page at the offset it was left at.
- The typing budget is untouched: nothing here scales with the document or the
  vault, and no scroll event renders.
- The remembered places are bounded by the trail's cap and die with it.

**Non-Goals:**

- A place for boards, the sidebar listings, the search results view, or the
  presentation view.
- Anything that survives a reload, or any control that reports a remembered
  place.
- Caret, selection, folds, or undo history.

## Decisions

### D1: Places live beside the trail, in a ref, not in `Trail`

The trail changes once per navigation, so it can be React state. An offset
changes on every scroll frame, so folding it into `Trail` would `setState` per
scroll and re-render App, the sidebar, and the pane — the exact cost the
keystroke budget forbids. Instead App holds `useRef(new Map<string, number>())`,
and the rules that touch it live as pure functions in `src/places.ts` next to
`history.ts` (`rememberPlace`, `placeOf`, `forgetPlace`, `prunePlaces`), so the
pruning is unit-testable the way the trail is.

Alternative rejected: keeping offsets in `Trail` as a parallel array. It would
force the trail's `append`/`step`/cap-drop rules to shuffle a second array for a
value no test of the trail cares about, and it still cannot avoid the per-scroll
render unless the array is mutated in place — at which point it is not trail
state either.

### D2: The pane reports its offset; App only remembers it

The pane owns the scroll container, so it owns a `passive` `scroll` listener
added in its mount effect, reading `paneRef.current.scrollTop` and handing
`(path, top)` to App through a ref-backed callback (the same live-prop pattern
the pane already uses for `onOpenReference` and `suggest`). App's handler writes
one integer into the map, skipping the write when the number is unchanged. No
allocation per event, no state, no render, and never on the keystroke path.

Alternatives rejected: reading the offset in the pane's unmount cleanup (element
refs are detached before passive cleanups run, so the value is gone), and
listening in App (it would need the pane's element, crossing the boundary the
pane exists to hold).

### D3: The map is pruned against the trail, not by its own cap

After every append or step App prunes the map to the paths the trail still
holds. That bounds it by `HISTORY_CAP` (20 numbers), costs O(cap) once per
navigation, and makes "a place is dropped when its entry is" true by
construction rather than by two caps agreeing.

### D4: The restore is one number handed to the pane, applied after the content

App materializes the offset into state at step time (`stepPlace:
{ path, top } | null`, `top` falling back to 0), cleared by the same effect that
consumes `stepped`. The pane receives `initialScroll` only while that state names
its path, and applies it inside the mount effect after `setContent` resolves,
then once more on the next animation frame if the first set did not land.

That second pass is not defensive padding: CodeMirror measures lazily, so a large
offset can clamp against a document that has not drawn its height yet. One retry
fixed it without a loop, a timer, or a poll. The retry is unconditional and
bounded — it never checks whether the page has room, because a page that shrank
since it was left should land at its end anyway, which is what the browser's own
clamp does; a second frame writes nothing, so it cannot spin.

The existing "reset on path change" effect is **not** reused for restores (D5).

### D5: Fresh opens stay at the top, and the two effects stay separate

A fresh navigation still means "show me this page", which is what the current
effect on `page?.path` does. It stays as it is. It runs before the editor mounts,
so a restore placed there would be clamped to 0 by an empty document — which is
why the restore lives in the mount effect instead. Only steps carry a place, so
no extra flag has to be reasoned about and the browser convention (back restores,
a link does not) is what the app does.

A re-seed of the same page (an external edit, `seedVersion`) is not a step and
restores nothing: the new pane starts at the top, exactly as it does today.

### D6: Only the page pane reads and writes places

The map is keyed by path and only `EditorPane` reports into it, so a board, a
file row, and a search result simply never gain a place and open where they do
now. A step onto a board therefore behaves as today; a step onto a page restores.
No `mode` checks are added anywhere.

### D7: Ships ungated, like the two changes before it

`AGENTS.md` asks a new capability to ship behind a build flag plus the app's
experimental switch, and also records that the toggle infrastructure retired with
reminders. This change refines Back and Forward rather than adding a surface: no
control, no route, no file. The two changes before it
(`warn-a-dirty-page-changed-elsewhere`, `reload-the-open-page-from-disk`) shipped
the same way, so it follows them instead of restoring a retired toggle for one
behavior. Gating it later would be one condition around `stepPlace` in `App`
plus one `features` entry.

## Measurement

Taken in Chromium against the dev build, with a 400-paragraph page scrolled to
4000 px and the numbers read from `performance.now()` in the page (three runs):

- **The offset lands with the page.** From the Back click to the restored offset
  is 34-51 ms, which is the pane remount any open pays (editor mount plus
  content); the offset is already correct when the rest of the page is, 4000 px
  in every run, so a step costs no extra visible wait.
- **Typing at the restored place costs what typing anywhere costs.** 0.86-0.93 ms
  per inserted character with the caret placed in the restored viewport, against
  0.86-0.93 ms at the top of the same page, and `scrollTop` was 4000 before and
  after 60 insertions, so nothing re-restores or re-measures per keystroke.
- **No long task from the change.** The one long task that showed up (54-66 ms)
  appeared in the run at the top of the page as well, so it is the document's own
  save on a 400-paragraph page, not the restore.

## Risks / Trade-offs

- **A restore lands short on a page CodeMirror has not drawn yet** → one frame
  retry; worst case the pane shows the furthest offset the page allows, never the
  top of a long page.
- **The page changed height since it was left** (edited elsewhere, shortened) →
  the browser clamps to the new end; no blank space, no error, and the reader can
  see they are at the bottom.
- **The same page twice in the trail** (Alpha, Beta, Alpha) shares one place →
  accepted in the proposal; the alternative needs places keyed by trail position
  and shifted on every append and cap drop.
- **A stale `stepPlace` leaking into a later open of the same path** → it is
  cleared in the same commit that consumes `stepped`, before any later
  navigation can render, and it is matched by path anyway.
- **A scroll listener on the pane** → passive, one integer write per event,
  skipped when unchanged; it does not run on typing and allocates nothing.
- **StrictMode's double mount** replays the restore → idempotent by nature; no
  bookkeeping needed.

No new ADR: this is session-only derived UI state, which ADR-0001 and ADR-0004
already allow, and it follows the trail's existing "memory only" rule.
