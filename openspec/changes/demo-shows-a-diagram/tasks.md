# Tasks

## 1. The page and its place in the guide

- [x] 1.1 Write `src/demo/vault/pages/Diagrams.md`: what a fenced `mermaid` block
      is, the demo's own drawing fence, the caret rule that brings the source
      back, and the guide's line pointing at #Welcome. Verify the page is
      well-formed Markdown and its only references are names the demo holds.
- [x] 1.2 Add the entry to `src/demo/vault/pages/Welcome.md`'s table of contents
      as item 11, in the same shape as the others, and verify the page still
      reads as a table of contents with no other change.
- [x] 1.3 Import the page in `src/demo/content.ts` and list it in `PAGES` in path
      order, so the demo's index holds it. Verify the demo opens on Welcome and
      `Files` lists the new row.

## 2. Tests

- [x] 2.1 Add `pages/Diagrams.md` to `GUIDE_PAGES` in
      `src/demo/content.test.ts` and verify the three guide tests pass (Welcome
      names it, it names Welcome, its references resolve).
- [x] 2.2 Add a step to the demo's e2e journey that opens the chapter from the
      Welcome page and waits for `figure.folio-diagram[data-state="drawn"] svg`,
      so a reader's path through the new page is exercised in a real browser.
- [x] 2.3 Run the unit and integration suite, `npx tsc -b`,
      `npx oxlint --deny-warnings --format=agent`, and `npm run build`.

## 3. Version

- [x] 3.1 Bump `version` in `package.json` by a minor (new demo content a user
      sees) and run `npm run changelog` so the badge's panel names the chapter.

## Workflow follow-up

- Run the full e2e suite, archive the change (syncing the `demo` spec into the
  main spec with its own version bump), push `master` to `origin` and `nas`, and
  publish the GitHub Release at the feature commit tagged `v<version>`.
