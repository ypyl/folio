// Build-time feature flags. A capability that ships behind a flag keeps its
// seams, so flipping the flag is the whole enable step (the `PRESENT_ENABLED`
// precedent). Flags are constants, not preferences: the app keeps no settings
// store and the vault holds no flag. They are read at call time, so a test can
// flip one without remounting the world.

export const features = {
  /**
   * Spreadsheets: opening `.xlsx` and `.xls` vault files in the main pane's
   * sheet view instead of downloading them. Off in the shipped build. A run can
   * turn it on with `VITE_SHEETS=1` (the e2e does), so the viewer stays
   * exercised while the shipped build hides it.
   */
  sheets: import.meta.env.VITE_SHEETS === '1',
}
