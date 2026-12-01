import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useWriters } from './useWriters'
import { DraftStore } from './editor/drafts'

// reload-the-open-page-from-disk: the hook owns the debounced saver, so it is
// also where a page's scheduled write is dropped when the file's text replaces
// it. The rest of the hook's behavior (the debounce, the compare-skip, the
// flush on a hidden tab) is exercised through App and the saver's own unit
// tests; this file holds the one call that has no other route.

afterEach(() => {
  vi.useRealTimers()
})

function writers(savePage = vi.fn(async () => true)) {
  const drafts = new DraftStore()
  drafts.open('pages/a.md', 'v1')
  const hook = renderHook(() =>
    useWriters({
      drafts,
      storage: {} as never,
      savePage,
      saveBoard: async () => true,
      session: null,
      bumpDraftVersion: () => {},
    }),
  )
  return { ...hook, drafts, savePage }
}

describe('useWriters cancelPage (reload-the-open-page-from-disk)', () => {
  it('drops the page’s scheduled write', async () => {
    vi.useFakeTimers()
    const { result, drafts, savePage, unmount } = writers()
    drafts.edit('pages/a.md', 'discarded edits')
    act(() => result.current.schedulePage('pages/a.md', 'discarded edits'))
    act(() => result.current.cancelPage('pages/a.md'))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(savePage).not.toHaveBeenCalled()
    unmount()
  })

  it('leaves another page’s write alone', async () => {
    vi.useFakeTimers()
    const drafts = new DraftStore()
    drafts.open('pages/a.md', 'v1')
    drafts.open('pages/b.md', 'v1')
    const savePage = vi.fn(async () => true)
    const { result, unmount } = renderHook(() =>
      useWriters({
        drafts,
        storage: {} as never,
        savePage,
        saveBoard: async () => true,
        session: null,
        bumpDraftVersion: () => {},
      }),
    )
    drafts.edit('pages/a.md', 'discarded')
    drafts.edit('pages/b.md', 'kept')
    act(() => {
      result.current.schedulePage('pages/a.md', 'discarded')
      result.current.schedulePage('pages/b.md', 'kept')
    })
    act(() => result.current.cancelPage('pages/a.md'))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(savePage.mock.calls).toEqual([['pages/b.md', 'kept']])
    unmount()
  })

  it('is a no-op with no folder open', () => {
    const savePage = vi.fn(async () => true)
    const { result } = renderHook(() =>
      useWriters({
        drafts: new DraftStore(),
        storage: undefined,
        savePage,
        saveBoard: async () => true,
        session: null,
        bumpDraftVersion: () => {},
      }),
    )
    expect(() => result.current.cancelPage('pages/a.md')).not.toThrow()
    expect(savePage).not.toHaveBeenCalled()
  })
})
