import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FakeFileHandle, FakeDirectoryHandle, buildTree } from './fakeHandle'
import { FileSystemVaultStorage } from './fs'
import { SCAN_RETRY_MS, useIndex } from './useIndex'

function vault(tree: ReturnType<typeof buildTree>): FileSystemVaultStorage {
  return new FileSystemVaultStorage(tree as unknown as FileSystemDirectoryHandle)
}

function fileOf(tree: ReturnType<typeof buildTree>, path: string): FakeFileHandle {
  const segments = path.split('/')
  let dir: FakeDirectoryHandle = tree
  for (const segment of segments.slice(0, -1)) {
    dir = dir.children.get(segment) as FakeDirectoryHandle
  }
  return dir.children.get(segments[segments.length - 1]) as FakeFileHandle
}

// Fake timers break vi.waitFor; plain act ticks flush the build/refresh
// microtask chains (probed: 10 ticks suffice for a small tree).
async function flushUntil(check: () => boolean, ticks = 50): Promise<void> {
  for (let i = 0; i < ticks && !check(); i++) await act(async () => {})
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useIndex', () => {
  it('stays idle without storage', () => {
    const { result } = renderHook(() => useIndex(undefined))
    expect(result.current.graph).toBeNull()
  })

  it('builds the graph for the storage on mount', async () => {
    const tree = buildTree({ pages: { 'a.md': 'see #B' } })
    const storage = vault(tree)
    const { result } = renderHook(() => useIndex(storage))
    await waitFor(() => expect(result.current.graph?.pages.has('pages/a.md')).toBe(true))
    expect(result.current.graph!.byName.get('a')).toBe('pages/a.md')
    expect(result.current.graph!.byName.get('b')).toBeUndefined()
  })

  it('refreshes on window focus after an external change', async () => {
    const tree = buildTree({ pages: { 'a.md': 'v1 #One' } })
    const storage = vault(tree)
    const { result } = renderHook(() => useIndex(storage))
    await waitFor(() => expect(result.current.graph?.pages.has('pages/a.md')).toBe(true))

    await act(async () => {
      await fileOf(tree, 'pages/a.md').writeContent('v2 #Two')
    })
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    await waitFor(() =>
      expect(result.current.graph?.pages.get('pages/a.md')?.content).toBe('v2 #Two'),
    )
    expect(result.current.graph?.backlinks.get('two')).toEqual(['pages/a.md'])
  })

  it('refreshes when the tab becomes visible', async () => {
    const tree = buildTree({ pages: { 'a.md': 'v1' } })
    const storage = vault(tree)
    const { result } = renderHook(() => useIndex(storage))
    await waitFor(() => expect(result.current.graph?.pages.has('pages/a.md')).toBe(true))

    await act(async () => {
      await fileOf(tree, 'pages/a.md').writeContent('v2')
    })
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await waitFor(() => expect(result.current.graph?.pages.get('pages/a.md')?.content).toBe('v2'))
  })

  it('does not scan on a timer while the tab stays in view', async () => {
    vi.useFakeTimers()
    try {
      const tree = buildTree({ pages: { 'a.md': 'v1' } })
      const storage = vault(tree)
      const list = vi.spyOn(storage, 'list')
      const { result } = renderHook(() => useIndex(storage))
      await flushUntil(() => result.current.graph?.pages.has('pages/a.md') === true)
      await act(async () => {
        await fileOf(tree, 'pages/a.md').writeContent('v2')
      })

      const calls = list.mock.calls.length
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10 * 60_000)
      })

      // No timer polls the folder: the change waits for focus or visibility.
      expect(list).toHaveBeenCalledTimes(calls)
      expect(result.current.graph?.pages.get('pages/a.md')?.content).toBe('v1')
    } finally {
      vi.useRealTimers()
    }
  })

  it('retries the first build after a failed scan', async () => {
    const tree = buildTree({ pages: { 'a.md': 'A' } })
    const storage = vault(tree)
    const list = FileSystemVaultStorage.prototype.list
    let fail = true
    vi.spyOn(FileSystemVaultStorage.prototype, 'list').mockImplementation(async function (
      this: FileSystemVaultStorage,
      path: string,
    ) {
      if (fail) throw new Error('denied')
      return list.call(this, path)
    })
    const { result } = renderHook(() => useIndex(storage))
    await flushUntil(() => false, 10)
    // The failed scan published nothing, and nothing else was tried yet.
    expect(result.current.graph).toBeNull()

    // The next refresh builds again from empty instead of staying idle forever.
    fail = false
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    await waitFor(() => expect(result.current.graph?.pages.has('pages/a.md')).toBe(true))
  })

  it('retries a failed first scan on its own, with no focus event', async () => {
    vi.useFakeTimers()
    try {
      const tree = buildTree({ pages: { 'a.md': 'A' } })
      const storage = vault(tree)
      const list = FileSystemVaultStorage.prototype.list
      let fail = true
      vi.spyOn(FileSystemVaultStorage.prototype, 'list').mockImplementation(async function (
        this: FileSystemVaultStorage,
        path: string,
      ) {
        if (fail) throw new Error('denied')
        return list.call(this, path)
      })
      const { result } = renderHook(() => useIndex(storage))
      await flushUntil(() => false, 10)
      expect(result.current.graph).toBeNull()

      // Nothing else asks for a scan: the retry is the app's own.
      fail = false
      await act(async () => {
        await vi.advanceTimersByTimeAsync(SCAN_RETRY_MS)
      })
      await flushUntil(() => result.current.graph !== null)
      expect(result.current.graph?.pages.has('pages/a.md')).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('rebuilds from empty when the storage changes', async () => {
    const treeA = buildTree({ pages: { 'a.md': 'A' } })
    const treeB = buildTree({ pages: { 'b.md': 'B' } })
    const { result, rerender } = renderHook(({ storage }) => useIndex(storage), {
      initialProps: { storage: vault(treeA) },
    })
    await waitFor(() => expect(result.current.graph?.pages.has('pages/a.md')).toBe(true))

    rerender({ storage: vault(treeB) })
    await waitFor(() => expect(result.current.graph?.pages.has('pages/b.md')).toBe(true))
    expect(result.current.graph?.pages.has('pages/a.md')).toBe(false)
  })

  it('lands a late write from the previous folder without taking over the new index', async () => {
    const treeA = buildTree({ pages: { 'a.md': 'a' } })
    const storageA = vault(treeA)
    const treeB = buildTree({ pages: { 'b.md': 'b' } })
    const storageB = vault(treeB)
    const { result, rerender } = renderHook(({ storage }) => useIndex(storage), {
      initialProps: { storage: storageA },
    })
    await waitFor(() => expect(result.current.graph?.pages.has('pages/a.md')).toBe(true))
    // The callback the old folder's pending flush still holds after the switch.
    const staleSave = result.current.savePage

    rerender({ storage: storageB })
    await waitFor(() => expect(result.current.graph?.pages.has('pages/b.md')).toBe(true))

    // The old folder's edit still lands in its own file.
    await act(async () => {
      expect(await staleSave('pages/a.md', 'late edit')).toBe(true)
    })
    expect(await storageA.read('pages/a.md')).toBe('late edit\n\n')

    // The shown index is still the new folder's, and its writes still work.
    expect(result.current.graph?.pages.has('pages/b.md')).toBe(true)
    await act(async () => {
      expect(await result.current.savePage('pages/b.md', 'edited b')).toBe(true)
    })
    expect(result.current.graph?.pages.get('pages/b.md')?.content).toBe('edited b\n\n')
  })

  it('savePage writes through and updates the graph immediately', async () => {
    const tree = buildTree({ pages: { 'a.md': 'v1 #One', 'b.md': 'other' } })
    const storage = vault(tree)
    const { result } = renderHook(() => useIndex(storage))
    await waitFor(() => expect(result.current.graph?.pages.has('pages/a.md')).toBe(true))

    let ok = false
    await act(async () => {
      ok = await result.current.savePage('pages/a.md', 'v2 #New')
    })
    expect(ok).toBe(true)
    // Disk written.
    expect(await storage.read('pages/a.md')).toBe('v2 #New\n\n')
    // Graph reflects the save without any refresh.
    expect(result.current.graph?.pages.get('pages/a.md')?.content).toBe('v2 #New\n\n')
    // Backlinks re-derived: New points back to a.md.
    expect(result.current.graph?.backlinks.get('new')).toEqual(['pages/a.md'])
  })

  it('savePage reports false on a failed write and leaves the graph unchanged', async () => {
    const tree = buildTree({ pages: { 'a.md': 'v1' } })
    const storage = vault(tree)
    const { result } = renderHook(() => useIndex(storage))
    await waitFor(() => expect(result.current.graph?.pages.has('pages/a.md')).toBe(true))

    const file = fileOf(tree, 'pages/a.md')
    file.createWritable = async () => {
      throw new DOMException('denied', 'SecurityError')
    }
    let ok = true
    await act(async () => {
      ok = await result.current.savePage('pages/a.md', 'v2')
    })
    expect(ok).toBe(false)
    expect(result.current.graph?.pages.get('pages/a.md')?.content).toBe('v1')
  })

  it('reloadPage folds text read from disk into the index and writes nothing', async () => {
    const tree = buildTree({ pages: { 'a.md': 'v1 #One', 'b.md': 'see #One' } })
    const storage = vault(tree)
    const { result } = renderHook(() => useIndex(storage))
    await waitFor(() => expect(result.current.graph?.pages.has('pages/a.md')).toBe(true))
    // Another tool edits the file while the tab stays focused: no scan happens.
    await fileOf(tree, 'pages/a.md').writeContent('v2 #One #New')
    const text = await storage.read('pages/a.md')
    const write = vi.spyOn(storage, 'write')
    const list = vi.spyOn(storage, 'list')

    let ok = false
    await act(async () => {
      ok = await result.current.reloadPage('pages/a.md', text)
    })
    expect(ok).toBe(true)
    expect(write).not.toHaveBeenCalled()
    expect(list).not.toHaveBeenCalled()
    expect(result.current.graph?.pages.get('pages/a.md')?.content).toBe('v2 #One #New\n\n')
    expect(result.current.graph?.backlinks.get('new')).toEqual(['pages/a.md'])
  })

  it('reloadPage reports false when the index cannot take the page', async () => {
    const tree = buildTree({ pages: { 'a.md': 'v1' } })
    const storage = vault(tree)
    const { result } = renderHook(() => useIndex(storage))
    await waitFor(() => expect(result.current.graph?.pages.has('pages/a.md')).toBe(true))
    vi.spyOn(storage, 'stat').mockRejectedValueOnce(new Error('gone'))

    let ok = true
    await act(async () => {
      ok = await result.current.reloadPage('pages/a.md', 'v2')
    })
    expect(ok).toBe(false)
    expect(result.current.graph?.pages.get('pages/a.md')?.content).toBe('v1')
  })

  it('drops a reload that lands after a folder switch', async () => {
    const treeA = buildTree({ pages: { 'a.md': 'a' } })
    const treeB = buildTree({ pages: { 'b.md': 'b' } })
    const { result, rerender } = renderHook(({ storage }) => useIndex(storage), {
      initialProps: { storage: vault(treeA) },
    })
    await waitFor(() => expect(result.current.graph?.pages.has('pages/a.md')).toBe(true))
    const staleReload = result.current.reloadPage

    rerender({ storage: vault(treeB) })
    await waitFor(() => expect(result.current.graph?.pages.has('pages/b.md')).toBe(true))

    await act(async () => {
      await staleReload('pages/a.md', 'reloaded a')
    })
    // The new folder's index is untouched by the old folder's read.
    expect(result.current.graph?.pages.has('pages/a.md')).toBe(false)
    expect(result.current.graph?.pages.get('pages/b.md')?.content).toBe('b')
  })

  it('a save targeting an idle index reports false', async () => {
    const { result } = renderHook(() => useIndex(undefined))
    expect(await result.current.savePage('pages/a.md', 'x')).toBe(false)
  })
})

describe('useIndex pins (add-pinned-pages)', () => {
  it('exposes the pins read from the vault meta file', async () => {
    const tree = buildTree({ pages: { 'a.md': 'a' }, '.folio': { 'pins.md': '- pages/a.md\n' } })
    const storage = vault(tree)
    const { result } = renderHook(() => useIndex(storage))
    await waitFor(() => expect(result.current.graph?.pages.has('pages/a.md')).toBe(true))
    expect(result.current.pins).toEqual(['pages/a.md'])
  })

  it('togglePin pins (prepend) and unpins through the meta file', async () => {
    const tree = buildTree({ pages: { 'a.md': 'a', 'b.md': 'b' } })
    const storage = vault(tree)
    const { result } = renderHook(() => useIndex(storage))
    await waitFor(() => expect(result.current.graph?.pages.has('pages/a.md')).toBe(true))

    expect(result.current.pins).toEqual([])
    let ok = false
    await act(async () => {
      ok = await result.current.togglePin('pages/a.md')
    })
    expect(ok).toBe(true)
    // Most recently pinned first.
    await act(async () => {
      await result.current.togglePin('pages/b.md')
    })
    expect(result.current.pins).toEqual(['pages/b.md', 'pages/a.md'])
    // Persisted on disk, header + list line.
    expect(await storage.read('.folio/pins.md')).toContain('- pages/b.md')

    await act(async () => {
      await result.current.togglePin('pages/b.md')
    })
    expect(result.current.pins).toEqual(['pages/a.md'])
    expect(await storage.read('.folio/pins.md')).not.toContain('- pages/b.md')
  })

  it('togglePin is referentially stable across renders', async () => {
    const tree = buildTree({ pages: { 'a.md': 'a' } })
    const storage = vault(tree)
    const { result } = renderHook(() => useIndex(storage))
    await waitFor(() => expect(result.current.graph?.pages.has('pages/a.md')).toBe(true))
    const first = result.current.togglePin
    await act(async () => {
      await result.current.togglePin('pages/a.md')
    })
    expect(result.current.togglePin).toBe(first)
  })

  it('keeps one empty pins identity while the graph is still building', () => {
    // The sidebar is memoized (add-page-history, D8), so a fresh [] on every
    // render before the index resolves would re-render it for nothing.
    const tree = buildTree({ pages: { 'a.md': 'a' } })
    const storage = vault(tree)
    const { result, rerender } = renderHook(() => useIndex(storage))
    const first = result.current.pins
    rerender()
    expect(result.current.graph).toBeNull()
    expect(result.current.pins).toBe(first)
  })

  it('togglePin reports false on a failed write and leaves pins unchanged', async () => {
    const tree = buildTree({ pages: { 'a.md': 'a' }, '.folio': { 'pins.md': '- pages/a.md\n' } })
    const storage = vault(tree)
    const { result } = renderHook(() => useIndex(storage))
    await waitFor(() => expect(result.current.graph?.pages.has('pages/a.md')).toBe(true))

    const folio = tree.children.get('.folio') as FakeDirectoryHandle
    const pinsFile = folio.children.get('pins.md') as FakeFileHandle
    pinsFile.createWritable = async () => {
      throw new DOMException('denied', 'SecurityError')
    }
    let ok = true
    await act(async () => {
      ok = await result.current.togglePin('pages/a.md') // would unpin
    })
    expect(ok).toBe(false)
    expect(result.current.pins).toEqual(['pages/a.md'])
  })

  it('togglePin against an idle index reports false', async () => {
    const { result } = renderHook(() => useIndex(undefined))
    expect(await result.current.togglePin('pages/a.md')).toBe(false)
  })
})

// The lost-replacement bug: two publishes race on one index, and the one that
// read first put its own reminders back over a rule the user had just set. Both
// directions are pinned here, because either can drop the user's choice.
describe('a publish that raced another (lost-replacement)', () => {
  const DAILY = { recurrence: 'daily' as const, anchor: '2026-09-02', target: 'Ana' }
  const WEEKLY = { recurrence: 'weekly' as const, anchor: '2026-09-02', target: 'Ana' }
  const treeWithDaily = () =>
    buildTree({
      pages: { 'a.md': 'a' },
      journals: { '2026-09-02.md': 'the day' },
      '.folio': { 'reminders.md': '- daily 2026-09-02 #[[Ana]]\n' },
    })

  it('keeps a replacement when a page save lands after it', async () => {
    const tree = treeWithDaily()
    const storage = vault(tree)
    const { result } = renderHook(() => useIndex(storage))
    await waitFor(() => expect(result.current.reminders).toEqual([DAILY]))

    // Hold the page's own file write, so the save is in flight across the
    // replacement, the way materializing a reminder line is while the user
    // confirms another recurrence.
    const realWrite = storage.write.bind(storage)
    let release = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    vi.spyOn(storage, 'write').mockImplementation(async (path, content) => {
      if (path === 'journals/2026-09-02.md') await gate
      return realWrite(path, content)
    })

    let saving: Promise<boolean> = Promise.resolve(false)
    await act(async () => {
      saving = result.current.savePage('journals/2026-09-02.md', 'the day\n\n#Ana\n')
    })
    await act(async () => {
      await result.current.saveReminders([WEEKLY])
    })
    expect(result.current.reminders).toEqual([WEEKLY])

    await act(async () => {
      release()
      await saving
    })
    // The page save landed, and the rule the user chose is still the one shown.
    expect(result.current.reminders).toEqual([WEEKLY])
    expect(result.current.graph?.pages.get('journals/2026-09-02.md')?.content).toContain('#Ana')
  })

  it('drops a refresh that started before a replacement landed', async () => {
    const tree = treeWithDaily()
    const storage = vault(tree)
    const { result } = renderHook(() => useIndex(storage))
    await waitFor(() => expect(result.current.reminders).toEqual([DAILY]))

    // Hold the refresh on the meta file's stat, with the pre-replacement mtime
    // it read first: everything it is about to build comes from before the
    // replacement below. Only the first call is held, so the replacement's own
    // stat (it heals that mtime) runs straight through.
    const realStat = storage.stat.bind(storage)
    let held = false
    let release = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    vi.spyOn(storage, 'stat').mockImplementation(async (path) => {
      const value = await realStat(path)
      if (path === '.folio/reminders.md' && !held) {
        held = true
        await gate
      }
      return value
    })

    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    await act(async () => {
      await result.current.saveReminders([WEEKLY])
    })

    await act(async () => {
      release()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    // The refresh published nothing: the pre-replacement rules never came back.
    expect(result.current.reminders).toEqual([WEEKLY])
  })
})

describe('the session trace (add-session-trace-logs)', () => {
  function recorder() {
    const events: { level: string; name: string; fields?: Record<string, unknown> }[] = []
    return {
      events,
      trace: {
        event: (
          level: 'info' | 'warn' | 'error',
          name: string,
          fields?: Record<string, unknown>,
        ) => {
          events.push({ level, name, fields })
        },
      },
    }
  }

  it('records a scan with what it covered', async () => {
    const tree = buildTree({ pages: { 'a.md': 'v1', 'b.md': 'v2' } })
    const storage = vault(tree)
    const { events, trace } = recorder()
    const { result } = renderHook(() => useIndex(storage, trace))
    await waitFor(() => expect(result.current.graph?.pages.has('pages/a.md')).toBe(true))
    await waitFor(() => expect(events.some((event) => event.name === 'scan')).toBe(true))
    const scan = events.find((event) => event.name === 'scan')!
    expect(scan.level).toBe('info')
    expect(scan.fields).toMatchObject({ files: 2, pages: 2 })
    expect(typeof scan.fields!.ms).toBe('number')
  })

  it('records the pages a refresh saw changed, added, and vanished', async () => {
    const tree = buildTree({ pages: { 'a.md': 'v1', 'b.md': 'v2' } })
    const storage = vault(tree)
    const { events, trace } = recorder()
    const { result } = renderHook(() => useIndex(storage, trace))
    await waitFor(() => expect(result.current.graph?.pages.has('pages/a.md')).toBe(true))

    await act(async () => {
      await fileOf(tree, 'pages/a.md').writeContent('')
      const pagesDir = tree.children.get('pages') as FakeDirectoryHandle
      pagesDir.children.delete('b.md')
      const added = new FakeFileHandle('c.md', 'new page')
      pagesDir.children.set('c.md', added)
    })
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    await waitFor(() => expect(events.some((event) => event.name === 'page-changed')).toBe(true))

    expect(events.find((event) => event.name === 'page-changed')!.fields).toEqual({
      path: 'pages/a.md',
      before: 2,
      after: 0,
    })
    expect(events.find((event) => event.name === 'page-vanished')!.fields).toEqual({
      path: 'pages/b.md',
      before: 2,
    })
    expect(events.find((event) => event.name === 'page-added')!.fields).toMatchObject({
      path: 'pages/c.md',
    })
  })

  it("records nothing extra for the app's own save", async () => {
    const tree = buildTree({ pages: { 'a.md': 'v1' } })
    const storage = vault(tree)
    const { events, trace } = recorder()
    const { result } = renderHook(() => useIndex(storage, trace))
    await waitFor(() => expect(result.current.graph?.pages.has('pages/a.md')).toBe(true))
    await act(async () => {
      await result.current.savePage('pages/a.md', 'v2')
    })
    events.length = 0
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    await waitFor(() => expect(events.some((event) => event.name === 'scan')).toBe(true))
    expect(events.some((event) => event.name === 'page-changed')).toBe(false)
  })
})
