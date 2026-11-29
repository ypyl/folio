# Tasks

## 1. The action and the declaration

- [x] 1.1 Add `current` to `src/agent/actions.ts` (design D1-D3): the open path's
  name from the index's `title`, else `stem` (and a board's label for a board),
  with path, kind (`journal` | `page` | `board`), and `today`; no page open
  answers `page: null`; no page text. Unit tests in `actions.test.ts` cover a
  page, a journal day, a board, nothing open, and the absent text.
- [x] 1.2 Declare `current_page` in `src/agent/tools.ts` as read-only within the
  budgets, and extend `tools.test.ts`'s name list and read-only set.

## 2. The pinned counts

- [x] 2.1 Move the pinned surface size from eleven to twelve wherever it is
  asserted: `modelContext.test.ts`, `App.integration.test.tsx`, the two agent
  e2e specs.

## 3. The circle

- [x] 3.1 Run the full suite: unit and integration tests, `tsc -b`, oxlint with
  `--deny-warnings`, `npm run build`, the e2e suite; then archive, sync the main
  specs, bump the version (minor), keep the changelog in step, commit, push to
  every remote, and publish the GitHub Release at the feature commit.
