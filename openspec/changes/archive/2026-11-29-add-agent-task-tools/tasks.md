# Tasks

## 1. The actions

- [x] 1.1 Add the `add` action to `src/agent/actions.ts` (design D1): refuse
  empty or multi-line text as `invalid`, append `- [ ] <text>` at the end of the
  page through `appendOpen` on the open page and `savePage` through `joined` on
  any other, and record one line added through the existing sink. Unit tests in
  `actions.test.ts` cover the appended line's form, the open-page append, the
  closed-page write, the refusals, and the record's counts.
- [x] 1.2 Add the `tick` action (design D2-D3): scan the page's current text
  line by line for task items by the ADR-0033 grammar, skipping fenced code
  blocks; refuse `not-found` and `ambiguous` with nothing written; toggle the
  single match's marker (`[ ]` to `[x]`, `[x]`/`[X]` to `[ ]`) through
  `replaceOpen` on the open page and a line-number replacement written by
  `savePage` on any other; record one added and one removed. Unit tests cover
  the toggle both directions, the indented task, the code-fence skip, the
  refusals, the open-page dispatch counts, and the closed-page write.

## 2. The declarations and the pinned set

- [x] 2.1 Declare `add_task` and `tick_task` in `src/agent/tools.ts`: names
  within 30 characters, descriptions within 500, parameter descriptions within
  150, both with `consequentialHint`, schemas requiring `name` and `text`.
  Extend `tools.test.ts`'s budget pinning over the two declarations.
- [x] 2.2 Move the pinned registered-name list in
  `tests/e2e/agent-browser.spec.ts` from nine to eleven, in declaration order.

## 3. The circle

- [x] 3.1 Run the full suite: unit and integration tests, `tsc -b`, oxlint
  with `--deny-warnings`, `npm run build`, the e2e suite; then archive the
  change, sync the main specs, bump the version, keep the changelog in step,
  commit, push to every remote, and publish the GitHub Release at the feature
  commit.
