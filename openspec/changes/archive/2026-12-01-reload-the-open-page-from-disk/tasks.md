# Tasks

## 1. The one-file read reaches the index

- [x] 1.1 Add `applyPageText(storage, current, path, content)` to
  `src/vault/index.ts`: build the page record from the text already read, stat
  the file for the snapshot, patch the graph, write nothing. Share the record
  body with `upsertPage`. Verify in `src/vault/index.test.ts` that the page's
  links and backlinks follow the new text, that the snapshot carries the new
  mtime, and that `storage.write` is never called.
- [x] 1.2 Wire `reloadPage(path, content)` in `src/vault/useIndex.ts` as a
  `useWriteThrough` action over `'graph'`. Verify in
  `src/vault/useIndex.integration.test.ts` that a published reload carries the
  new text, that a failed index patch reports false, and that a folder switch
  while the read is in flight drops the result.

## 2. The control, the confirmation, and the page it replaces

- [x] 2.1 Add `onReload` and `reloadFailed` to `StatusBar`: the control renders
  in the path group beside the item's name, named for the page and the read, and
  the group carries nothing without the prop. Verify in
  `src/components/StatusBar.test.tsx` that the control appears with its
  accessible name where the prop is given and not otherwise.
- [x] 2.2 Give `saveStateLabel` a `reloadFailed` input, ordered after the folder
  phases and before the save states. Verify in `src/components/saveLabel.test.ts`
  that "Reload failed" outranks "Unsaved changes" and "New page", and that a
  restoring or indexing folder still wins.
- [x] 2.3 Add `ConfirmReload` (native `<dialog>`, Cancel focused, Escape acts as
  Cancel, copy naming the page and the discarded edits). Verify in
  `src/components/ConfirmReload.test.tsx` that the copy names the page, that
  Cancel is focused on open, and that Escape reports a cancel.
- [x] 2.4 In `App`: read the open path through the folder's storage, publish it
  with `reloadPage`, then `drafts.reseed` and the seed-version bump so the pane
  remounts; supply `onReload` only for a page or journal day the index lists
  with a file; keep the failure flag derived from `draftVersion`. Verify in
  `src/App.integration.test.tsx`: a clean page shows the file's text without a
  prompt; a board, a page with no file, the results view, and the no-folder
  state offer no control.

## 3. A dirty page is asked, and its discarded text is never written

- [x] 3.1 Add `cancel(path)` to `src/editor/saver.ts` and
  `cancelPage(path)` to `src/useWriters.ts`. Verify in
  `src/editor/saver.test.ts` that a cancelled entry is not written by the next
  flush and that a new edit re-arms it, and in the writers' test that the hook
  passes the path through.
- [x] 3.2 App: a dirty draft opens the confirmation, cancelling changes nothing,
  confirming cancels the pending write, reads, publishes, reseeds, and remounts.
  Verify in `src/App.integration.test.tsx`: the page keeps its edits on cancel,
  the file and the draft hold the file's text after confirming, and the discarded
  text is never written to the folder.
- [x] 3.3 App: a failed read leaves the draft and the text as they were and the
  bar reports "Reload failed", which clears on a successful reload, an edit, or
  another page. Verify in `src/App.integration.test.tsx` with a storage whose
  `read` rejects, and in `src/components/StatusBar.test.tsx` for the label.

## 4. Outside-the-app proof and the standing checks

- [x] 4.1 Add an e2e in `tests/e2e/vault.spec.ts`: with a page open and the tab
  focused, `writeVaultFile` changes the file, the reload control shows the new
  text, and the folder's other files are untouched. Run `npm run test:e2e` and
  verify it passes with no leftover dev server (`npm run kill:dev` afterwards).
- [x] 4.2 Bump `version` in `package.json` (minor, new user-facing capability)
  and run `npm run changelog`; verify `CHANGELOG.md` carries the entry and the
  status bar's badge names the new version.
- [x] 4.3 Run `npx oxlint --fix`, `npm run fmt`, then
  `npx oxlint --deny-warnings --format=agent`; verify no warning remains.
- [x] 4.4 Run `npm run test:unit`, `npm run test:integration`, `tsc -b`, and
  `npm run build`; verify all pass.

## Workflow follow-up

- Archive the change, syncing the main `vault`, `editing`, and `workspace` specs.
- Commit in the history's two-commit shape: the feature commit (code, tests,
  docs, delta specs, minor bump) and the archive commit (synced specs, moved
  change directory, patch bump).
- Push `master` to `origin` and `nas`, then publish the GitHub Release
  `v<feature version>` at the feature commit, with notes drawn from
  `CHANGELOG.md`.
