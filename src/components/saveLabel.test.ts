// The one source of the shell's status copy (give-the-phone-a-navigation-bar,
// design D2). The folder's phases outrank the page's save state, and reopening
// the folder outranks indexing it (show-what-is-loading).

import { describe, expect, it } from 'vitest'
import { saveStateLabel } from './saveLabel'

describe('saveStateLabel', () => {
  it('names reopening the folder before anything else', () => {
    expect(
      saveStateLabel({ saveState: 'dirty', newPage: false, indexing: true, restoring: true }),
    ).toBe('Opening your notes…')
  })

  it('names the index build once the folder is open', () => {
    expect(saveStateLabel({ saveState: 'dirty', newPage: false, indexing: true })).toBe(
      'Indexing notes…',
    )
  })

  it('reports the page once neither phase is running', () => {
    expect(
      saveStateLabel({ saveState: 'dirty', newPage: false, indexing: false, restoring: false }),
    ).toBe('Unsaved changes')
    expect(saveStateLabel({ saveState: 'clean', newPage: false, indexing: false })).toBeNull()
  })

  it('reads a new page apart from a plain unsaved one', () => {
    expect(saveStateLabel({ saveState: 'dirty', newPage: true, indexing: false })).toBe(
      'New page: created on first save',
    )
  })

  // The elsewhere-edit signal (warn-a-dirty-page-changed-elsewhere): the
  // conflict outranks the plain unsaved line, and the folder phases and a
  // failed or in-flight save outrank the conflict.
  it('names an edit made elsewhere over the plain unsaved line', () => {
    expect(
      saveStateLabel({ saveState: 'dirty', newPage: false, indexing: false, conflicted: true }),
    ).toBe('Edited elsewhere')
  })

  it('keeps the folder phases above the conflict', () => {
    expect(
      saveStateLabel({
        saveState: 'dirty',
        newPage: false,
        indexing: true,
        conflicted: true,
      }),
    ).toBe('Indexing notes…')
  })

  it('keeps a failed or in-flight save above the conflict', () => {
    expect(
      saveStateLabel({ saveState: 'failed', newPage: false, indexing: false, conflicted: true }),
    ).toBe('Save failed')
    expect(
      saveStateLabel({ saveState: 'saving', newPage: false, indexing: false, conflicted: true }),
    ).toBe('Saving…')
  })

  it('ignores the conflict flag while the page is clean', () => {
    expect(
      saveStateLabel({ saveState: 'clean', newPage: false, indexing: false, conflicted: true }),
    ).toBeNull()
  })

  // The reload report (reload-the-open-page-from-disk, design D6): the reader
  // asked for the file and did not get it, so it is the bar's news even while
  // the page has unsaved edits; the folder's own phases still outrank it.
  it('names a failed reload ahead of the save state', () => {
    expect(
      saveStateLabel({ saveState: 'dirty', newPage: false, indexing: false, reloadFailed: true }),
    ).toBe('Reload failed')
    expect(
      saveStateLabel({ saveState: 'clean', newPage: false, indexing: false, reloadFailed: true }),
    ).toBe('Reload failed')
  })

  it('keeps the folder phases above a failed reload', () => {
    expect(
      saveStateLabel({
        saveState: 'clean',
        newPage: false,
        indexing: true,
        restoring: true,
        reloadFailed: true,
      }),
    ).toBe('Opening your notes…')
    expect(
      saveStateLabel({ saveState: 'clean', newPage: false, indexing: true, reloadFailed: true }),
    ).toBe('Indexing notes…')
  })
})
