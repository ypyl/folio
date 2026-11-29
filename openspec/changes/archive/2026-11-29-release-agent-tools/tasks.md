# Tasks

## 1. The gate goes

- [x] 1.1 In `src/App.tsx`: remove the `usePrerelease` state, the
  `features.agentTools || prerelease` computation, and the gate from the
  registration effect (register on mount, `retire` on unmount), the activity
  record, and the status bar's and rail's conditional props. In
  `src/agent/useActivity.ts`: drop the `enabled` argument and update
  `useActivity.test.tsx`.
- [x] 1.2 Delete `src/features.ts`, `src/features.test.ts`, `src/prerelease.ts`,
  `src/prerelease.test.ts`, and the switch slot, popup, styles, props, and their
  tests in `src/components/FolderRail.tsx` / `FolderRail.test.tsx`.
- [x] 1.3 Amend ADR-0036's status line and its "whole surface ships off" bullet
  (design D5).

## 2. The tests state the released behavior

- [x] 2.1 `src/App.integration.test.tsx`: the experimental-switch describe
  becomes gate-free record tests; the tool-surface describe registers on mount
  and retires on unmount instead of on switch flips; the remaining tool-call
  tests drop their `gateOn()` helper.
- [x] 2.2 `tests/e2e/agent.spec.ts`: delete the switch test, and the record test
  asserts the control without flipping anything.
  `tests/e2e/agent-browser.spec.ts`: the registered set is asserted after load,
  with no flip and no retire-on-flip. `tests/e2e/diagnostics.spec.ts`: drop the
  switch assertion and its comment.

## 3. The circle

- [x] 3.1 Run the full suite: unit and integration tests, `tsc -b`, oxlint
  with `--deny-warnings`, `npm run build`, the e2e suite; then archive the
  change, sync the main specs (removing the `prerelease` capability's spec
  file), bump the version (minor), keep the changelog in step, commit, push to
  every remote, and publish the GitHub Release at the feature commit.
