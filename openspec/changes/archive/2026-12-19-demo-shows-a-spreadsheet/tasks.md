# Tasks

## 1. Demo workbook and seeding

- [x] 1.1 Add `src/demo/vault/assets/budget.xlsx` (a valid two-sheet workbook)
  and inline-import it in `src/demo/content.ts` as a Blob seeded at
  `assets/budget.xlsx`; verify `content.test.ts` lists the workbook and its
  bytes begin with the ZIP signature.
- [x] 1.2 Add `src/demo/vault/pages/Spreadsheets.md` and import it into the
  demo's guide pages; verify the content test's guide list and Welcome links
  pass.
- [x] 1.3 Update `Welcome.md` (table of contents, quick-try bullet, assets path
  row) and `Assets.md` to name the workbook and link the Spreadsheets chapter;
  verify the guide tests pass.

## 2. Spec, docs, and verification

- [x] 2.1 Update the README demo description to include spreadsheets among the
  guide's chapters and the demo's assets; verify the wording matches the seeded
  vault.
- [x] 2.2 Extend `tests/e2e/demo.spec.ts` to open the Spreadsheets chapter from
  Welcome and open the demo workbook in the sheet view, asserting its sheet
  names and values and the Files listing's `budget.xlsx` row; verify the demo
  e2e passes.
- [x] 2.3 Run `vitest run`, `tsc -b`, `oxlint --deny-warnings`, `fmt:check`,
  `npm run build`, and the full e2e suite.

## Workflow follow-up

- Bump `package.json` to 0.111.0, commit the feature, amend with regenerated
  `CHANGELOG.md`.
- Archive the change with the OpenSpec CLI, bump to 0.111.1, and commit the
  archive.
- Push `master` to both remotes and publish GitHub Release `v0.111.0` at the
  feature commit.

