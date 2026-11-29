// Build-time feature flags. A capability that ships behind a flag keeps its
// seams, so flipping the flag is the whole enable step (the `PRESENT_ENABLED`
// precedent). Flags are constants, not preferences: the app keeps no settings
// store and the vault holds no flag. They are read at call time, so a test can
// flip one without remounting the world.
//
// A flagged capability is enabled by its flag OR by the app's experimental
// switch (prerelease): the flag is the shipped default and the test override,
// the switch lets a user try it without a rebuild (add-agent-activity-log, the
// shape gate-reminders-behind-a-flag and add-prerelease-mode settled). Diagrams
// left this file on release (release-mermaid-diagrams): the mermaid fence is a
// shipped render, not a gated one.

export const features = {
  /**
   * The agent's tool surface (add-webmcp-tools) and the record of what it did
   * (add-agent-activity-log): pages a browser agent reads and writes on the
   * user's behalf, the session's account of those actions, and the status bar's
   * disclosure onto it. Off in the shipped build. The e2e turns it on through
   * the app's experimental switch, so the engine stays exercised while the
   * shipped build registers no tool and shows no surface.
   */
  agentTools: import.meta.env.VITE_AGENT_TOOLS === '1',
  /**
   * The elsewhere-edit signal (warn-a-dirty-page-changed-elsewhere): the
   * status bar names a page whose unsaved edits started from text the file no
   * longer holds, and its label takes the file's text back. Off in the shipped
   * build; the e2e flips the app's experimental switch instead of rebuilding.
   */
  conflictSignal: import.meta.env.VITE_CONFLICT_SIGNAL === '1',
}

/** What a gated capability turns on, as the rail's experimental popup states it
 *  (explain-the-experimental-switch): one entry per flag in `features`, so the
 *  popup can neither describe a capability that no flag gates nor omit one that
 *  a flag gates. `features.test.ts` holds the two sets equal. */
export type ExperimentalFeature = {
  /** The build-time flag that gates it. */
  flag: keyof typeof features
  /** The capability's name, as the popup lists it. */
  label: string
  /** One line under the name: what turning the switch on enables. */
  detail: string
}

export const experimentalFeatures: readonly ExperimentalFeature[] = [
  {
    flag: 'agentTools',
    label: 'Agent tools',
    detail: 'Lets a browser AI agent read and edit pages, and records what it did',
  },
  {
    flag: 'conflictSignal',
    label: 'Edited elsewhere',
    detail: 'Warns when another tab or tool changes a page you are editing',
  },
]
