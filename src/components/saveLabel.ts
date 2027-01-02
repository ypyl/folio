import type { DraftStatus } from '../editor/drafts'

// The save-state copy shared by the wide status bar and the compact app bar
// (give-the-phone-a-navigation-bar, design D2): one source, so the two surfaces
// cannot drift. The folder's own phases outrank the save state: reopening a
// stored folder outranks indexing it (show-what-is-loading), which outranks the
// page's unsaved state; a page that has no file yet reads as a new page rather
// than a plain unsaved one.
const SAVE_LABELS: Record<Exclude<DraftStatus, 'clean'>, string> = {
  dirty: 'Unsaved changes',
  saving: 'Saving…',
  failed: 'Save failed',
}

// The elsewhere-edit signal (warn-a-dirty-page-changed-elsewhere): the one
// label a dirty draft never explains on its own. It names the fact the
// refresh found - the file changed under edits the user is still making - and
// the wide bar's control with the same text takes the file's text back.
export const EDITED_ELSEWHERE = 'Edited elsewhere'

export function saveStateLabel({
  saveState,
  newPage,
  indexing,
  restoring = false,
  conflicted = false,
  reloadFailed = false,
}: {
  saveState: DraftStatus
  newPage: boolean
  indexing: boolean
  /** The app is reopening its stored folder (show-what-is-loading): the step
   *  before the index builds, so it reads first. */
  restoring?: boolean
  /** The open page's unsaved edits started from text the file no longer holds
   *  (warn-a-dirty-page-changed-elsewhere). Names the conflict instead of the
   *  plain unsaved line - it is the more specific fact - but never above the
   *  folder phases or a failed save, and never for a draft that is not dirty:
   *  a save in flight or failed is its own, more actionable state. */
  conflicted?: boolean
  /** The latest reload from disk could not read the file
   *  (reload-the-open-page-from-disk, design D6). It outranks the save states:
   *  the reader asked for the file and did not get it, and the draft's own
   *  state is unchanged by the attempt. */
  reloadFailed?: boolean
}): string | null {
  if (restoring) return 'Opening your notes…'
  if (indexing) return 'Indexing notes…'
  if (reloadFailed) return 'Reload failed'
  if (saveState === 'clean') return null
  if (saveState === 'dirty' && conflicted) return EDITED_ELSEWHERE
  if (saveState === 'dirty' && newPage) return 'New page: created on first save'
  return SAVE_LABELS[saveState]
}
