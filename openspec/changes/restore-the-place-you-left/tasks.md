# Tasks

## 1. The places module

- [x] 1.1 Add `src/places.ts`: `rememberPlace(map, path, top)` (no write when the
      number is unchanged), `placeOf(map, path)`, `forgetPlace(map, path)`, and
      `prunePlaces(map, trail)` which keeps only the paths `trail.entries` holds.
      Verify with `src/places.test.ts` covering each function, including a prune
      that drops a path the trail no longer holds and keeps one it still does.
- [x] 1.2 Test that the map never exceeds `HISTORY_CAP` after a session of opens
      and steps that walks past the cap, driving the real `appendTrail` /
      `stepTrail` from `history.ts` so the two rules cannot drift.

## 2. App remembers, prunes, and hands a place to the pane

- [x] 2.1 Hold the places in a ref (`useRef(new Map())`), pass a stable
      `onPlace` callback to the pane, and write the offset it reports. Verify the
      callback identity is stable across renders (the pane keys on it) by reading
      App's memo dependencies, and that no state is set from a scroll.
- [x] 2.2 Prune after every open and every step, and clear the map where the
      trail is cleared on a folder switch. Verify with an App integration test:
      step Back after a folder switch restores nothing and Back is unavailable.
- [x] 2.3 Add the step place: `handleBack` and `handleForward` materialize
      `{ path, top }` (`top` from `placeOf`, falling back to `0`) into state, the
      recording effect clears it along with `stepped`, and the pane receives
      `initialScroll` only while it names that pane's path. Verify the state is
      cleared on the next open with an App integration test.
- [x] 2.4 Cover the whole route in an App integration test: open Alpha, scroll
      it, follow a reference to Beta, scroll Beta, Back restores Alpha's offset,
      Forward restores Beta's, and a fresh open of Alpha from the sidebar lands
      at the top with the trail unchanged otherwise.

## 3. The pane reports its offset and restores a given one

- [x] 3.1 Add a passive `scroll` listener in the pane's mount effect that reads
      `paneRef.current.scrollTop` and calls the live `onPlace` through a ref,
      removing it on teardown. Verify with an `EditorPane` integration test that
      a scroll reports the offset and that a remount stops reporting.
- [x] 3.2 Apply `initialScroll` after `adapter.setContent(...)` resolves, with one
      unconditional retry on the next animation frame when the first set did not
      land. Verify with an `EditorPane` integration test that a given offset is
      applied, that a clamped offset is retried once and never loops, and that no
      offset means the top as today (the existing `fix-editor-scroll-jump` test
      still passes).
- [x] 3.3 Keep the reset-on-path-change effect as the fresh-open rule and note
      in its comment that a step's restore is applied by the mount effect (D5).
      Verify a page switched to fresh opens at the top while a stepped-to page
      opens at its place.

## 4. Integration and hardening

- [x] 4.1 Add an e2e covering the reported journey in a real browser: a long
      page scrolled down, a reference followed, Back restores the offset, then
      Forward restores the child's. Run it against `npm run dev:test` and sweep
      with `npm run kill:dev` afterwards, confirming the log said `ready in`.
- [x] 4.2 Measure the restore in the browser on a long page: confirm the offset
      lands where it was left, and that a keystroke after a restore costs no
      re-measurement beyond the editor's own. Record the numbers in the change's
      notes.
- [x] 4.3 Run the full gate: the unit and integration suite, `tsc -b`, `npx
      oxlint --deny-warnings --format=agent`, and `npm run build`.
- [ ] 4.4 Bump `version` in `package.json` by a minor (a new user-facing
      capability) and run `npm run changelog` so the badge's panel lists the new
      `feat:` entry.

## 5. Documentation

- [x] 5.1 Check whether `MIGRATION_LOGSEQ_FOLIO.md` or `NOTES.md` describes page
      switching resetting the scroll, and update the sentence if so. Verify by
      reading the edited section.

## Workflow follow-up

- Archive the change after the gate passes, syncing the `history` and `editing`
  specs and bumping the version in the archive commit.
- Push `master` to `origin` and `nas`, and publish the GitHub Release at the
  feature commit tagged `v<version>` with notes drawn from `CHANGELOG.md`.
