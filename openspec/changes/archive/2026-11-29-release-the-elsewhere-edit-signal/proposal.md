# Proposal

## Why

The elsewhere-edit signal is complete and has been behind the experimental
toggle since it landed: the conflict label, its take-the-disk-text control,
the derived detection that never touches the typing path, and the
self-clearing rule. The unit and integration suites and the e2e have
exercised all of it since, but in a shipped build someone has to find the
rail's flask and flip it before a second tab's overwrite stops being silent.

The gate also misstates the feature's weight. A page that no one else
touches renders nothing new, the detector runs only when a scan publishes or
a save lands, and the label costs one compare over two strings the app
already holds. That is the property that made it acceptable to ship behind a
toggle, and it is the property that makes it safe to ship on: a warning that
a folder is being read honestly costs nothing until it is true.

The gate has also drifted from what it implies. `features.conflictSignal ||
prerelease` means the experimental switch, whose popup says it turns on the
agent's tools, also silently changes how the save state reads. After this
change the switch means the one capability still gated.

## What Changes

- **The signal ships in every build.** The `VITE_CONFLICT_SIGNAL` flag, its
  description in `experimentalFeatures`, and the `flag || switch` gate in
  `App` go, and the status bar and the compact line report the conflict
  without being handed a gate. The detection, the label precedence, the
  control, and the self-clearing rule stay exactly as they are.
- **The e2e runs the build a user runs.** The editing case drops its switch
  flip and asserts the warning with no flask to find, and the agent spec's
  tooltip names the one capability the switch still turns on.
- **Prerelease mode stays.** The agent's tools are still gated, so the
  rail's switch, its preference, and its spec remain; its popup names one
  capability again.
- **The docs say the feature is here.** `README.md` gains the warning as a
  Features bullet.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `editing`: the status-bar requirement's conflict paragraph loses its gate
  conditional and its gate-off scenario, and a new requirement states that
  the signal is on in every build, with no build-time flag and no app-level
  switch gating it.

## Non-goals

- No change to the warning itself: the label, its precedence, the control,
  the take-the-disk-text resolution, and the self-clearing rule stay as they
  are.
- No merge view, no conflict text diff, no watching beyond the existing
  focus and visibility refreshes — the non-goals of the change that added
  the signal stand.
- No change to the agent's gate, the experimental switch, or the prerelease
  preference.
- No change to the write itself: the save stays last-write-wins; the signal
  makes the existing rule visible.

## Impact

- `src/features.ts`: the `conflictSignal` flag and its `experimentalFeatures`
  entry go; the module's comments name the one capability still gated.
- `src/features.test.ts`: the two conflictSignal flag cases go.
- `src/App.tsx`: `conflictSignalEnabled` goes; the bar and the compact line
  receive the conflict and its control unconditionally.
- `src/App.integration.test.tsx`: the gate flip in the conflict helper goes,
  and the gate-off case is deleted with the gate.
- `tests/e2e/editing.spec.ts`: the switch flip goes; the case runs on the
  shipped build.
- `tests/e2e/agent.spec.ts`: the tooltip assertions for the second popup row
  go.
- `README.md`: the Features list gains the warning.
- Version bump: a minor bump for the feature commit, a patch for the archive
  commit.
