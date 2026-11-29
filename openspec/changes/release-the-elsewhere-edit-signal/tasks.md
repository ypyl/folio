# Tasks

## 1. The gate goes

- [x] 1.1 In `src/features.ts`, delete the `conflictSignal` flag and its
  `experimentalFeatures` entry, and reword the module's comments for the one
  capability still gated; `src/features.test.ts` drops the two conflictSignal
  cases and keeps the sets-equal case. Verify by running
  `npx vitest run src/features.test.ts`.
- [x] 1.2 In `src/App.tsx`, delete `conflictSignalEnabled` and hand the wide
  bar and the compact line the conflict and its control unconditionally
  (`mode === 'page' && pageConflict`, `takeDiskVersion`). Verify by reading
  that no surface reads a flag or the preference before reporting.
- [x] 1.3 In `src/App.integration.test.tsx`, drop the gate flip from the
  conflict helper and delete the gate-off case with the gate. Verify by
  running `npx vitest run src/App.integration.test.tsx`.

## 2. The run and the docs say the capability is here

- [x] 2.1 In `tests/e2e/editing.spec.ts`, drop the switch flip and reword the
  case's comment: the warning needs no flask. In
  `tests/e2e/agent.spec.ts`, drop the two tooltip assertions for the second
  popup row, so the popup names the one capability the switch still gates.
  Verify by running `npx playwright test tests/e2e/editing.spec.ts
  tests/e2e/agent.spec.ts`.
- [x] 2.2 Add the warning to `README.md` as a Features bullet. Verify by
  reading the bullet says what the bar does and what its control takes back.

## 3. Version

- [x] 3.1 Bump `version` in `package.json` (minor: a capability that shipped
  off is now on) and regenerate `CHANGELOG.md` with `npm run changelog`.

## 4. Integration verification

- [x] 4.1 Run the unit and integration suites, `npx tsc -b`, `npx oxlint
  --deny-warnings`, and `npm run build`; verify all green.
- [x] 4.2 Run the whole e2e suite with no feature environment variable;
  verify all green and sweep dev servers with `npm run kill:dev`.

## Workflow follow-up

- Archive the change, syncing the main `editing` spec (the modified
  requirement and the added one) and moving the change directory.
- Push `master` to every remote and publish the feature release at the
  feature commit, with notes drawn from `CHANGELOG.md`.
