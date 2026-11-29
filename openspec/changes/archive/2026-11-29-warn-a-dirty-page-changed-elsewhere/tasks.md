# Tasks

## 1. Flag and label

- [x] 1.1 Add `conflictSignal` to `features.ts` (`VITE_CONFLICT_SIGNAL === '1'`,
  off) and one entry to `experimentalFeatures` ("Edited elsewhere", what the
  switch turns on); verify `src/features.test.ts` still passes with the two
  sets held equal (extend it to two flags).
- [x] 1.2 Add the `conflicted` input to `saveStateLabel` and the "Edited
  elsewhere" label, answering it only for a dirty draft; verify
  `src/components/saveLabel.test.ts` covers the label, its precedence over
  "Unsaved changes", and its rank below the folder phases and "Save failed".

## 2. Detection and resolution

- [x] 2.1 Add `samePageText(a, b)` to `src/vault/trailing.ts`: equality of the
  two texts' `withTrailingBlankLine` forms, computed without building either;
  verify `src/vault/trailing.test.ts` covers raw-vs-normalized pairs
  (terminal empty line, no trailing newline, empty text) and agreement with
  `withTrailingBlankLine` on random pairs.
- [x] 2.2 In `App.tsx`, derive the conflict (`openDraft` dirty, disk text
  defined, `samePageText` false) in a memo keyed on the draft's saved text and
  the graph's page content, gate it on `features.conflictSignal || prerelease`,
  and add the resolution handler (`drafts.reseed` + the two version bumps);
  verify the memo never runs on a keystroke by reading its deps.
- [x] 2.3 In `App.integration.test.tsx`, cover the flow end to end: type into a
  page, change the file through the storage, publish a scan, and the label
  shows; activate the control and the pane shows the file's text clean; type
  and let the save land and the signal clears; with the gate off none of the
  surface appears. Verify by running the suite.

## 3. The wide status bar's control

- [x] 3.1 Add `conflicted` and `onTakeDisk` to `StatusBar` and render the
  status text as a button (accessible name naming the action) only while both
  are present; verify `src/components/StatusBar.test.tsx` covers the control,
  its accessible name, and that the label stays plain text otherwise.
- [x] 3.2 Pass the compact app bar's status line through unchanged copy (the
  label flows from `saveStateLabel`); verify by reading the App wiring, no
  new control on the compact bar.

## 4. End-to-end

- [x] 4.1 Add a case to `tests/e2e/editing.spec.ts`: flip the experimental
  switch on the rail, open a page, type, write the file from outside through
  `writeVaultFile`, dispatch the window focus, and the bar shows "Edited
  elsewhere"; activate it and the editor shows the file's text. Verify by
  running `npm run test:e2e`.

## Workflow follow-up

- Run the full unit and integration suite, `tsc -b`, `oxlint
  --deny-warnings`, `npm run build`, and the e2e suite, then archive the
  change, commit and push `master` to every remote, and publish the
  feature release.
