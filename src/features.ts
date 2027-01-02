// Build-time feature flags. A capability that ships behind a flag keeps its
// seams, so flipping the flag is the whole enable step (the `PRESENT_ENABLED`
// precedent). Flags are constants, not preferences: the app keeps no settings
// store and the vault holds no flag. They are read at call time, so a test can
// flip one without remounting the world.

export const features = {
  /**
   * HTML files: opening `.html` and `.htm` vault files in the main pane's HTML
   * view instead of downloading them. Off in the shipped build. A run can turn
   * it on with `VITE_HTML=1` (the e2e does), so the viewer stays exercised while
   * the shipped build hides it.
   */
  html: import.meta.env.VITE_HTML === '1',
}
