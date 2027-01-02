import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EditorAdapter, StaticBlock } from '../editor/editor'
import type { Suggestion } from '../vault/suggest'
import { EditorPane, type EditorPaneHandle } from './EditorPane'
import { collectFiles, withPastedName } from './dropAssets'
import { linkForAsset } from '../vault/link'

// Replace the real editor transport with FakeEditor for component tests
// (design D1): the pane is tested against the seam contract. Instances are
// registered so tests can drive changes and assert what was loaded.
const instances = vi.hoisted(() => ({ list: [] as EditorAdapter[] }))
vi.mock('../editor/codemirror', async () => {
  const { FakeEditor } = await import('../editor/fakeEditor')
  return {
    CodeMirrorAdapter: class extends FakeEditor {
      constructor() {
        super()
        instances.list.push(this)
      }
    },
  }
})

const page = { path: 'notes.md', title: 'notes', kind: 'page' as const, content: '' }

function fake(): FakeEditorView {
  return instances.list[instances.list.length - 1] as FakeEditorView
}

type FakeEditorView = EditorAdapter & {
  content: string
  setContents: string[]
  insertions: string[]
  insertionPoints: ({ left: number; top: number } | null)[]
  chords: string[]
  assetReaders: ((path: string) => Promise<Blob>)[]
  emitChange: (markdown: string) => void
  emitRender: () => void
  emitReferenceClick: (target: string) => void
  blocks: StaticBlock[]
  highlights: number[][]
  destructed: boolean
  mounted: boolean
  suggest: (query: string) => Suggestion[]
  suggestFiles: (query: string, onlyImages: boolean) => Suggestion[]
}

afterEach(() => {
  instances.list.length = 0
})

/** A controllable IntersectionObserver so a pane test can drive the viewport
 *  lifecycle (bound-image-render-cost): `observe` records the target, and
 *  `emit` delivers the entry the test chooses. */
class ControlledObserver {
  static instances: ControlledObserver[] = []
  readonly observed: Element[] = []
  disconnected = false
  private readonly callback: IntersectionObserverCallback
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback
    ControlledObserver.instances.push(this)
  }
  observe(target: Element): void {
    this.observed.push(target)
  }
  unobserve(): void {}
  disconnect(): void {
    this.disconnected = true
  }
  takeRecords(): IntersectionObserverEntry[] {
    return []
  }
  emit(target: Element, isIntersecting: boolean): void {
    this.callback(
      [
        {
          target,
          isIntersecting,
          intersectionRatio: isIntersecting ? 1 : 0,
        } as unknown as IntersectionObserverEntry,
      ],
      this as unknown as IntersectionObserver,
    )
  }
}

describe('EditorPane', () => {
  it('renders only the editor surface with the initial content and no title heading', async () => {
    render(
      <EditorPane
        page={{ ...page, title: 'Welcome' }}
        initialContent="# hello"
        onChange={() => {}}
      />,
    )
    // The pane shows the file content only: no page-title heading is rendered.
    expect(within(screen.getByRole('main')).queryByRole('heading', { level: 1 })).toBeNull()
    // No fold control and no left control lane (remove-list-folding): the pane
    // is only the editable surface.
    expect(document.querySelector('.folio-fold-arrow')).toBeNull()
    expect(document.querySelector('li.folio-fold-item')).toBeNull()
    await act(async () => {})
    const editor = fake()
    expect(editor.mounted).toBe(true)
    expect(editor.setContents).toEqual(['# hello'])
    expect(editor.content).toBe('# hello')
  })

  it('exposes the editor blocks through the handle without changing the document', async () => {
    const ref = createRef<EditorPaneHandle>()
    render(<EditorPane ref={ref} page={page} initialContent="# A" onChange={() => {}} />)
    await act(async () => {})
    const editor = fake()
    editor.blocks = [{ type: 'heading', html: '<h1>A</h1>' }]
    expect(ref.current?.staticBlocks()).toEqual([{ type: 'heading', html: '<h1>A</h1>' }])
    expect(editor.content).toBe('# A')
  })

  it('reports ready once after the editor mounts with its content', async () => {
    const onReady = vi.fn()
    render(<EditorPane page={page} initialContent="# A" onChange={() => {}} onReady={onReady} />)
    await act(async () => {})
    // Fires once per mount, after the seed lands (add-row-context-menu).
    expect(onReady).toHaveBeenCalledTimes(1)
  })

  it('forwards edits to onChange with the serialized markdown', async () => {
    const onChange = vi.fn()
    render(<EditorPane page={page} initialContent="v1" onChange={onChange} />)
    await act(async () => {})
    await act(async () => {
      fake().emitChange('# edited')
    })
    expect(onChange).toHaveBeenCalledWith('# edited')
  })

  it('forwards a reference activation to onOpenReference with its target', async () => {
    const onOpenReference = vi.fn()
    render(
      <EditorPane
        page={page}
        initialContent="See #Inbox"
        onChange={() => {}}
        onOpenReference={onOpenReference}
      />,
    )
    await act(async () => {})
    await act(async () => {
      fake().emitReferenceClick('Inbox')
    })
    expect(onOpenReference).toHaveBeenCalledWith('Inbox', 'page')
  })

  // The adapter mounts once, so the pane hands the source over through a ref and
  // the live one is the app's current pool (add-reference-autocomplete, D8).
  it('gives the editor the completion source, keeping it current across renders', async () => {
    const first = (): Suggestion[] => [{ name: 'reading', path: 'reading.md', match: [0, 4] }]
    const second = (): Suggestion[] => [
      { name: 'reading list', path: 'reading list.md', match: [0, 4] },
    ]
    const { rerender } = render(
      <EditorPane page={page} initialContent="" onChange={() => {}} suggest={first} />,
    )
    await act(async () => {})
    expect(
      fake()
        .suggest('read')
        .map((row) => row.name),
    ).toEqual(['reading'])
    rerender(<EditorPane page={page} initialContent="" onChange={() => {}} suggest={second} />)
    expect(
      fake()
        .suggest('read')
        .map((row) => row.name),
    ).toEqual(['reading list'])
  })

  it('offers nothing when the app supplies no completion source', async () => {
    render(<EditorPane page={page} initialContent="" onChange={() => {}} />)
    await act(async () => {})
    expect(fake().suggest('read')).toEqual([])
    expect(fake().suggestFiles('read', false)).toEqual([])
  })

  // The destination picker's pool reaches the editor through the same seam
  // (add-asset-references, design D3/D4), and the narrowing travels with the
  // query rather than being baked into the source.
  it('gives the editor the file source, narrowed by what is being written', async () => {
    const rows: Suggestion[] = [
      { name: 'q3-report.pdf', path: 'assets/q3-report.pdf', match: [0, 2] },
      { name: 'q3.png', path: 'assets/q3.png', match: [0, 2] },
    ]
    const suggestFiles = (_query: string, onlyImages: boolean): Suggestion[] =>
      rows.filter((row) => !onlyImages || row.path.endsWith('.png'))
    render(
      <EditorPane page={page} initialContent="" onChange={() => {}} suggestFiles={suggestFiles} />,
    )
    await act(async () => {})
    expect(fake().suggestFiles('q3', false)).toHaveLength(2)
    expect(
      fake()
        .suggestFiles('q3', true)
        .map((row) => row.name),
    ).toEqual(['q3.png'])
  })

  it('destroys the editor on unmount', async () => {
    const { unmount } = render(<EditorPane page={page} initialContent="v1" onChange={() => {}} />)
    await act(async () => {})
    const editor = fake()
    unmount()
    expect(editor.destructed).toBe(true)
  })

  it('locates and marks a search match once the content settles', async () => {
    render(
      <EditorPane
        page={page}
        initialContent={'Body'}
        onChange={() => {}}
        highlight={{ blocks: [1], nonce: 1 }}
      />,
    )
    await act(async () => {})
    expect(fake().highlights).toEqual([[1]])
  })

  it('re-marks when the highlight changes on a page already open', async () => {
    const { rerender } = render(
      <EditorPane
        page={page}
        initialContent={'Body'}
        onChange={() => {}}
        highlight={{ blocks: [0], nonce: 1 }}
      />,
    )
    await act(async () => {})
    await act(async () => {
      rerender(
        <EditorPane
          page={page}
          initialContent={'Body'}
          onChange={() => {}}
          highlight={{ blocks: [2], nonce: 2 }}
        />,
      )
    })
    expect(fake().highlights).toEqual([[0], [2]])
  })

  it('points a vault image reference at the file bytes through the reader', async () => {
    const read = vi.fn(async () => new Blob(['png']))
    const { unmount } = render(
      <EditorPane
        page={page}
        initialContent={'![photo](assets/photo.png)'}
        onChange={() => {}}
        readAsset={read}
      />,
    )
    // The editor renders the reference as an image element; the pane points it
    // at the file's bytes.
    const img = await waitFor(() => {
      const el = document.querySelector(`main img`)
      expect(el).not.toBeNull()
      return el as HTMLImageElement
    })
    await waitFor(() => expect(read).toHaveBeenCalledWith('assets/photo.png'))
    await waitFor(() => expect(img.getAttribute('src')).toMatch(/^blob:/))
    expect(img.getAttribute('alt')).toBe('photo')
    // The document text is untouched: only the rendered element was re-pointed.
    expect(fake().content).toBe('![photo](assets/photo.png)')
    // The page's URLs go with its editor.
    const url = img.getAttribute('src')
    const revoke = vi.spyOn(URL, 'revokeObjectURL')
    unmount()
    expect(revoke.mock.calls.map(([u]) => u)).toContain(url)
    revoke.mockRestore()
  })

  it('leaves vault image references alone without a reader', async () => {
    render(
      <EditorPane page={page} initialContent={'![photo](assets/photo.png)'} onChange={() => {}} />,
    )
    const img = await waitFor(() => {
      const el = document.querySelector(`main img`)
      expect(el).not.toBeNull()
      return el as HTMLImageElement
    })
    expect(img.getAttribute('src')).toBe('assets/photo.png')
  })

  it('reads a vault image when the pane shows it, and releases it when it leaves', async () => {
    const revoke = vi.spyOn(URL, 'revokeObjectURL')
    vi.stubGlobal('IntersectionObserver', ControlledObserver)
    ControlledObserver.instances.length = 0
    try {
      const read = vi.fn(async () => new Blob(['png']))
      render(
        <EditorPane
          page={page}
          initialContent={'![photo](assets/photo.png)'}
          onChange={() => {}}
          readAsset={read}
        />,
      )
      const img = await waitFor(() => {
        const el = document.querySelector(`main img`)
        expect(el).not.toBeNull()
        return el as HTMLImageElement
      })
      const observer = await waitFor(() => {
        const el = ControlledObserver.instances[0]
        expect(el).toBeDefined()
        return el
      })
      expect(observer.observed).toContain(img)
      // The pane registers the image but reads nothing until it is needed.
      expect(read).not.toHaveBeenCalled()
      act(() => observer.emit(img, true))
      await waitFor(() => expect(read).toHaveBeenCalledWith('assets/photo.png'))
      await waitFor(() => expect(img.getAttribute('src')).toMatch(/^blob:/))
      const url = img.getAttribute('src')
      act(() => observer.emit(img, false))
      expect(revoke.mock.calls.map(([u]) => u)).toContain(url)
    } finally {
      vi.unstubAllGlobals()
      revoke.mockRestore()
    }
  })

  // render-vault-images / ADR-0028: CodeMirror mounts an image widget only when
  // it scrolls into view, with no document change, so the pane must re-register
  // images on every render, not only on an edit.
  it('registers an image the editor mounts on a viewport change', async () => {
    vi.stubGlobal('IntersectionObserver', ControlledObserver)
    ControlledObserver.instances.length = 0
    try {
      const read = vi.fn(async () => new Blob(['png']))
      render(
        <EditorPane page={page} initialContent={'hello'} onChange={() => {}} readAsset={read} />,
      )
      // Wait for the editor to mount and seed, so the surface is the live one.
      await waitFor(() => expect(fake().setContents).toContain('hello'))
      const surface = document.querySelector('.fake-editor-surface') as HTMLElement
      const observer = await waitFor(() => {
        const el = ControlledObserver.instances[0]
        expect(el).toBeDefined()
        return el
      })
      // The editor mounts a new image element without touching the document.
      const late = document.createElement('img')
      late.setAttribute('src', 'assets/late.png')
      surface.appendChild(late)
      act(() => fake().emitRender())
      expect(observer.observed).toContain(late)
      act(() => observer.emit(late, true))
      await waitFor(() => expect(read).toHaveBeenCalledWith('assets/late.png'))
      await waitFor(() => expect(late.getAttribute('src')).toMatch(/^blob:/))
    } finally {
      vi.unstubAllGlobals()
    }
  })

  // open-vault-assets: the pane hands the adapter the vault reader a link into
  // the vault is opened with, read at activation time through the live prop.
  it('attaches the vault reader to the adapter and reads through the prop', async () => {
    const read = vi.fn(async () => new Blob(['pdf']))
    render(<EditorPane page={page} initialContent="" onChange={() => {}} readAsset={read} />)
    await act(async () => {})
    const attached = fake().assetReaders
    expect(attached).toHaveLength(1)
    await expect(attached[0]('assets/a.pdf')).resolves.toBeInstanceOf(Blob)
    expect(read).toHaveBeenCalledWith('assets/a.pdf')
  })

  it('answers a vault read with nothing when the pane has no reader', async () => {
    render(<EditorPane page={page} initialContent="" onChange={() => {}} />)
    await act(async () => {})
    const attached = fake().assetReaders
    expect(attached).toHaveLength(1)
    await expect(attached[0]('assets/a.pdf')).rejects.toThrow()
  })

  it('does not read the vault for an edit that leaves a vault link in the page', async () => {
    const read = vi.fn(async () => new Blob(['pdf']))
    render(
      <EditorPane
        page={page}
        initialContent={'[Q3](assets/a.pdf)'}
        onChange={() => {}}
        readAsset={read}
      />,
    )
    await act(async () => {})
    act(() => fake().emitChange('[Q3](assets/a.pdf)\n\nmore'))
    expect(read).not.toHaveBeenCalled()
  })

  it('writes nothing when a vault file is read for a link', async () => {
    const read = vi.fn(async () => new Blob(['pdf']))
    const onChange = vi.fn()
    render(
      <EditorPane
        page={page}
        initialContent={'[Q3](assets/a.pdf)'}
        onChange={onChange}
        readAsset={read}
      />,
    )
    await act(async () => {})
    await fake().assetReaders[0]('assets/a.pdf')
    expect(read).toHaveBeenCalledWith('assets/a.pdf')
    // The gesture reads: the reference, the document, and the save stream are
    // all exactly as they were.
    expect(fake().insertions).toEqual([])
    expect(fake().content).toBe('[Q3](assets/a.pdf)')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('shows the empty states without mounting an editor', async () => {
    // The open-folder hint is the supported-browser case: stub the picker the
    // brand screen is gated on (warn-unsupported-browser).
    vi.stubGlobal('showDirectoryPicker', vi.fn())
    try {
      const { rerender } = render(
        <EditorPane page={null} emptyHint="notes" initialContent="" onChange={() => {}} />,
      )
      screen.getByText('Your notes appear here.')
      rerender(
        <EditorPane page={null} emptyHint="open-folder" initialContent="" onChange={() => {}} />,
      )
      screen.getByText('Open a folder to begin.')
      expect(screen.queryByText('Chrome, Edge, or Brave required')).toBeNull()
      expect(instances.list).toHaveLength(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('states the browser requirement when the browser cannot open folders', async () => {
    render(
      <EditorPane
        page={null}
        emptyHint="browser-unsupported"
        initialContent=""
        onChange={() => {}}
      />,
    )
    // The requirement replaces the instruction: "open a folder" is not
    // something this browser can do (warn-unsupported-browser).
    // A warning card, not a recolored tagline (highlight-the-browser-warning).
    screen.getByText('Chrome, Edge, or Brave required')
    screen.getByText(/File System Access API/)
    screen.getByText(/You can still open the guided demo/)
    expect(screen.queryByText('Open a folder to begin.')).toBeNull()
    // The mark stays decorative and no control promises a folder action.
    expect(screen.getByRole('main').querySelector('[aria-hidden="true"]')).not.toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
    expect(instances.list).toHaveLength(0)
  })

  it('leads with the stored folder when its permission is pending (make-the-phone-read-like-an-app)', () => {
    const onReconnect = vi.fn()
    const onOpenFolder = vi.fn()
    render(
      <EditorPane
        page={null}
        emptyHint="open-folder"
        initialContent=""
        onChange={() => {}}
        reconnect={{ name: 'notes', onReconnect }}
        onOpenFolder={onOpenFolder}
        onDemo={() => {}}
      />,
    )
    const reconnect = screen.getByRole('button', { name: 'Continue with notes' })
    expect(reconnect.className).toContain('btn-primary')
    // The picker stays, one step quieter, for a different folder.
    const picker = screen.getByRole('button', { name: 'Open a different folder' })
    expect(picker.className).toContain('btn-secondary')
    fireEvent.click(reconnect)
    expect(onReconnect).toHaveBeenCalledTimes(1)
    expect(onOpenFolder).not.toHaveBeenCalled()
  })

  it('offers the guided demo in both supported and unsupported states (add-guided-demo)', () => {
    const onDemo = vi.fn()
    const { rerender } = render(
      <EditorPane
        page={null}
        emptyHint="open-folder"
        initialContent=""
        onChange={() => {}}
        onDemo={onDemo}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Open the guided demo' }))
    expect(onDemo).toHaveBeenCalledTimes(1)

    rerender(
      <EditorPane
        page={null}
        emptyHint="browser-unsupported"
        initialContent=""
        onChange={() => {}}
        onDemo={onDemo}
      />,
    )
    // The demo needs no folder, so it is the one action an unsupported browser
    // can still take.
    screen.getByText(/You can still open the guided demo/)
    screen.getByRole('button', { name: 'Open the guided demo' })
  })

  it('shows the demo session-only notice only for the demo (make-the-demo-notice-visible)', () => {
    const { rerender } = render(
      <EditorPane page={page} initialContent="# A page" onChange={() => {}} demo />,
    )
    screen.getByText('Changes last for this session and are never saved to your disk.')
    screen.getByText('Demo')

    rerender(<EditorPane page={page} initialContent="# A page" onChange={() => {}} demo={false} />)
    expect(
      screen.queryByText('Changes last for this session and are never saved to your disk.'),
    ).toBeNull()
  })

  it('shows the app introduction and names where the tour is taken (tour-lives-in-the-demo)', () => {
    const { rerender } = render(
      <EditorPane
        page={null}
        emptyHint="open-folder"
        initialContent=""
        onChange={() => {}}
        tourHint
      />,
    )
    screen.getByText(/Folio is a local-first notes app/)
    // simplify-the-brand-screen: the facts are three labeled items, not a
    // sentence, under the headline and the actions.
    screen.getByRole('heading', { level: 1, name: 'Open a folder to begin.' })
    const facts = within(screen.getByRole('main')).getAllByRole('listitem')
    expect(facts.map((item) => item.textContent)).toEqual([
      'Pages & journalsPlain Markdown files',
      'Wiki links#word or #[[Page]]',
      'Whiteboards#!board',
    ])
    // The tour is the demo's (tour-lives-in-the-demo): the screen names it and
    // offers no control that opens it.
    screen.getByText(/the tour starts from the \? at the bottom of the left rail/)
    expect(screen.queryByRole('button', { name: 'Take the tour' })).toBeNull()

    // At or below the breakpoint the tour does not exist, so the screen says
    // nothing about it.
    rerender(
      <EditorPane page={null} emptyHint="open-folder" initialContent="" onChange={() => {}} />,
    )
    expect(screen.queryByText(/the tour starts from/)).toBeNull()
  })

  it('hides the introduction during the transitional notes hint (add-landing-page-info)', () => {
    render(
      <EditorPane page={null} emptyHint="notes" initialContent="" onChange={() => {}} tourHint />,
    )
    expect(screen.queryByText(/Folio is a local-first notes app/)).toBeNull()
    expect(screen.queryByText(/the tour starts from/)).toBeNull()
    // simplify-the-brand-screen: the facts belong with the introduction, so
    // they are absent from the transitional hint too.
    expect(screen.queryByRole('listitem')).toBeNull()
  })

  it('links to the project repository on the brand screen (add-github-link)', () => {
    render(<EditorPane page={null} emptyHint="open-folder" initialContent="" onChange={() => {}} />)
    const link = screen.getByRole('link', { name: 'Folio on GitHub' })
    expect(link.getAttribute('href')).toBe('https://github.com/ypyl/folio')
    expect(link.getAttribute('target')).toBe('_blank')
    // add-issue-report-note: the link sits in a line saying where issues go.
    screen.getByText(/Found a bug or have a feature request\?/)
  })

  it('shows the loading state instead of the empty hint while the index builds', async () => {
    render(
      <EditorPane page={null} loading emptyHint="notes" initialContent="" onChange={() => {}} />,
    )
    // The in-progress status is announced in the status bar, not here
    // (add-status-bar); the pane keeps only the decorative skeleton lines.
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByText('Your notes appear here.')).toBeNull()
    expect(screen.queryByText('Open a folder to begin.')).toBeNull()
    // Placeholders are decorative, never read as content.
    const main = screen.getByRole('main')
    expect(main.querySelector('[aria-hidden="true"] .skeleton')).not.toBeNull()
    // No editor is mounted for a placeholder surface.
    expect(instances.list).toHaveLength(0)
  })

  describe('pane scroll (fix-editor-scroll-jump)', () => {
    it('keeps the scroll position when the same page refreshes, resets on page switch', async () => {
      const a = { ...page, path: 'a.md' }
      const { rerender } = render(<EditorPane page={a} initialContent="x" onChange={() => {}} />)
      await act(async () => {})
      const pane = screen.getByRole('main') as HTMLElement
      pane.scrollTop = 400

      // Same path, new object — the post-save index rebuild. Scroll survives.
      rerender(<EditorPane page={{ ...a, content: 'y' }} initialContent="x" onChange={() => {}} />)
      expect(pane.scrollTop).toBe(400)

      // A real page switch resets the pane to the top.
      rerender(
        <EditorPane
          key="b.md"
          page={{ ...page, path: 'b.md' }}
          initialContent="z"
          onChange={() => {}}
        />,
      )
      await act(async () => {})
      expect((screen.getByRole('main') as HTMLElement).scrollTop).toBe(0)
    })
  })

  describe('the place a page was left at (restore-the-place-you-left)', () => {
    const pane = () => screen.getByRole('main') as HTMLElement

    it('opens at the offset it is handed', async () => {
      render(<EditorPane page={page} initialContent="x" initialScroll={480} onChange={() => {}} />)
      await act(async () => {})
      expect(pane().scrollTop).toBe(480)
    })

    it('opens at the top when it is handed no offset', async () => {
      render(<EditorPane page={page} initialContent="x" initialScroll={0} onChange={() => {}} />)
      await act(async () => {})
      expect(pane().scrollTop).toBe(0)
    })

    it('reports where the page is left as it scrolls', async () => {
      const onPlace = vi.fn()
      render(<EditorPane page={page} initialContent="x" onPlace={onPlace} onChange={() => {}} />)
      await act(async () => {})
      pane().scrollTop = 240
      fireEvent.scroll(pane())
      expect(onPlace).toHaveBeenCalledWith('notes.md', 240)
    })

    it('stops reporting once the pane is gone', async () => {
      const onPlace = vi.fn()
      const { unmount } = render(
        <EditorPane page={page} initialContent="x" onPlace={onPlace} onChange={() => {}} />,
      )
      await act(async () => {})
      const el = pane()
      unmount()
      fireEvent.scroll(el)
      expect(onPlace).not.toHaveBeenCalled()
    })

    it('tries once more when the offset does not land, and never loops', async () => {
      // A browser clamps a scrollTop past the content's end and jsdom keeps any
      // value, so the clamp is simulated here: every element is empty, so only 0
      // sticks. That makes the first set miss, which is the case the retry
      // exists for.
      const proto = Element.prototype as unknown as Record<string, unknown>
      const original = Object.getOwnPropertyDescriptor(proto, 'scrollTop')!
      const tops = new WeakMap<Element, number>()
      let writes = 0
      Object.defineProperty(proto, 'scrollTop', {
        configurable: true,
        get(this: Element) {
          return tops.get(this) ?? 0
        },
        set(this: Element, value: number) {
          writes += 1
          tops.set(this, Math.max(0, Math.min(value, 0)))
        },
      })
      const frames: FrameRequestCallback[] = []
      const raf = vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((cb) => {
        frames.push(cb)
        return frames.length
      })
      try {
        render(
          <EditorPane page={page} initialContent="x" initialScroll={480} onChange={() => {}} />,
        )
        await act(async () => {})
        expect(pane().scrollTop).toBe(0)
        expect(frames).toHaveLength(1)

        writes = 0
        act(() => {
          frames[0](0)
        })
        // One retry writes once more and asks for no further frame, so a page
        // that has no room for the offset cannot spin.
        expect(writes).toBe(1)
        expect(frames).toHaveLength(1)
      } finally {
        raf.mockRestore()
        Object.defineProperty(proto, 'scrollTop', original)
      }
    })
  })

  describe('empty-page placeholder (journal-home)', () => {
    // The pane gates the hint with data-empty; the copy rides the inheriting
    // --placeholder variable so the CSS ::before on the empty paragraph can
    // read it (attr() would look on the surface's own element, not here).
    const editorEl = () =>
      (screen.getByRole('main') as HTMLElement).querySelector<HTMLElement>('[data-empty]')

    it('shows the placeholder on an empty page', async () => {
      render(<EditorPane page={page} initialContent="" onChange={() => {}} />)
      await act(async () => {})
      const el = editorEl()
      expect(el).not.toBeNull()
      expect(el!.style.getPropertyValue('--placeholder').replace(/^'|'$/g, '')).toBe(
        'Start typing…',
      )
    })

    it('never shows the placeholder on a page with content', async () => {
      render(<EditorPane page={page} initialContent="# hello" onChange={() => {}} />)
      await act(async () => {})
      expect(editorEl()).toBeNull()
    })

    it('returns the placeholder when all content is deleted', async () => {
      const onChange = vi.fn()
      render(<EditorPane page={page} initialContent="v1" onChange={onChange} />)
      await act(async () => {})
      expect(editorEl()).toBeNull()
      await act(async () => {
        fake().emitChange('')
      })
      expect(editorEl()).not.toBeNull()
      expect(onChange).toHaveBeenCalledWith('')
    })
  })

  describe('asset drop (asset-drag-drop)', () => {
    const dt = (files: File[]): DataTransfer =>
      ({
        files,
        items: files.map((f) => ({ kind: 'file', getAsFile: () => f })),
        types: [],
        getData: () => '',
      }) as unknown as DataTransfer

    it('collects plain files and ignores directories', () => {
      const f = new File(['x'], 'a.png')
      const dir = new File([], 'folder')
      const dt = {
        items: [
          { kind: 'file', getAsFile: () => f },
          { kind: 'file', webkitGetAsEntry: () => ({ isDirectory: true }), getAsFile: () => dir },
        ],
      } as unknown as DataTransfer
      expect(collectFiles(dt)).toEqual([f])
    })

    it.each([
      ['image.png', /^pasted-\d{8}-\d{6}\.png$/],
      ['blob', /^pasted-\d{8}-\d{6}\.png$/],
      ['image.jpeg', /^pasted-\d{8}-\d{6}\.jpeg$/],
      ['Q3 report.pdf', /^Q3 report\.pdf$/],
      ['pasted-20260101-101010.png', /^pasted-20260101-101010\.png$/],
    ])('withPastedName(%s) names the asset', (name, expected) => {
      const named = withPastedName(new File(['x'], name, { type: 'image/png' }))
      expect(named.name).toMatch(expected)
      // The bytes and the type survive the rename.
      expect(named.type).toBe('image/png')
    })

    it('names a nameless bitmap from its MIME type so it still links as an image', () => {
      const named = withPastedName(new File(['x'], 'blob', { type: 'image/webp' }))
      expect(named.name).toMatch(/^pasted-\d{8}-\d{6}\.webp$/)
      expect(linkForAsset(`assets/${named.name}`)).toMatch(/^!\[/)
    })

    it.each([
      ['assets/photo.png', '![photo](assets/photo.png)'],
      ['assets/photo-1.png', '![photo-1](assets/photo-1.png)'],
      ['assets/notes.pdf', '[notes](assets/notes.pdf)'],
      ['assets/IMG.JPG', '![IMG](assets/IMG.JPG)'],
      ['assets/noext', '[noext](assets/noext)'],
      // A name a Markdown destination cannot hold raw is escaped, so the text
      // written is a link (add-asset-references, design D6).
      ['assets/Q3 report.pdf', '[Q3 report](assets/Q3%20report.pdf)'],
      ['assets/a (draft).pdf', '[a (draft)](assets/a%20%28draft%29.pdf)'],
      ['assets/100% done.pdf', '[100% done](assets/100%25%20done.pdf)'],
      ['assets/café.pdf', '[café](assets/café.pdf)'],
    ])('linkForAsset(%s) -> %s', (path, expected) => {
      expect(linkForAsset(path)).toBe(expected)
    })

    it('inserts one link per landed file, in drop order', async () => {
      const onAttachFiles = vi.fn(async () => ['assets/a.png', 'assets/b.pdf'])
      render(
        <EditorPane
          page={page}
          initialContent="x"
          onChange={() => {}}
          onAttachFiles={onAttachFiles}
        />,
      )
      await act(async () => {})
      fireEvent.drop(screen.getByRole('main'), {
        dataTransfer: dt([new File(['a'], 'a.png'), new File(['b'], 'b.pdf')]),
      })
      await act(async () => {})
      const editor = fake()
      // One insert, so the first link cannot end up after the second one.
      expect(editor.insertions).toEqual(['![a](assets/a.png)[b](assets/b.pdf)'])
    })

    it('never calls onAttachFiles when no page is open', async () => {
      const onAttachFiles = vi.fn()
      render(
        <EditorPane
          page={null}
          initialContent=""
          onChange={() => {}}
          onAttachFiles={onAttachFiles}
        />,
      )
      fireEvent.drop(screen.getByRole('main'), { dataTransfer: dt([new File(['x'], 'x.png')]) })
      await act(async () => {})
      expect(onAttachFiles).not.toHaveBeenCalled()
    })
  })

  describe('pasted files (attach-pasted-files)', () => {
    // jsdom has no DataTransfer, so a clipboard is the same plain shape the drop
    // tests use, plus the text the handler reads (design D2).
    const clipboard = (files: File[], text = ''): DataTransfer =>
      ({
        files,
        items: files.map((f) => ({ kind: 'file', getAsFile: () => f })),
        getData: () => text,
      }) as unknown as DataTransfer

    it('attaches a pasted bitmap under a timestamped name and links it', async () => {
      const onAttachFiles = vi.fn(async (files: File[]) => files.map((f) => `assets/${f.name}`))
      render(
        <EditorPane
          page={page}
          initialContent="x"
          onChange={() => {}}
          onAttachFiles={onAttachFiles}
        />,
      )
      await act(async () => {})
      const bitmap = new File(['png'], 'image.png', { type: 'image/png' })
      await act(async () => {
        fireEvent.paste(screen.getByRole('main'), { clipboardData: clipboard([bitmap]) })
      })
      const sent = onAttachFiles.mock.calls[0][0]
      expect(sent).toHaveLength(1)
      expect(sent[0].name).toMatch(/^pasted-\d{8}-\d{6}\.png$/)
      expect(fake().insertions).toEqual([
        `![${sent[0].name.replace('.png', '')}](assets/${sent[0].name})`,
      ])
    })

    it('keeps the name of a pasted file that has one', async () => {
      const onAttachFiles = vi.fn(async (_files: File[]) => ['assets/Q3 report.pdf'])
      render(
        <EditorPane
          page={page}
          initialContent="x"
          onChange={() => {}}
          onAttachFiles={onAttachFiles}
        />,
      )
      await act(async () => {})
      const pdf = new File(['pdf'], 'Q3 report.pdf', { type: 'application/pdf' })
      await act(async () => {
        fireEvent.paste(screen.getByRole('main'), { clipboardData: clipboard([pdf]) })
      })
      expect(onAttachFiles.mock.calls[0][0][0].name).toBe('Q3 report.pdf')
      expect(fake().insertions).toEqual(['[Q3 report](assets/Q3%20report.pdf)'])
    })

    it('leaves a clipboard with text to the editor, files and all', async () => {
      const onAttachFiles = vi.fn(async (_files: File[]) => ['assets/a.png'])
      render(
        <EditorPane
          page={page}
          initialContent="x"
          onChange={() => {}}
          onAttachFiles={onAttachFiles}
        />,
      )
      await act(async () => {})
      const clipboard2 = clipboard([new File(['png'], 'image.png')], 'plain text')
      fireEvent.paste(screen.getByRole('main'), { clipboardData: clipboard2 })
      await act(async () => {})
      expect(onAttachFiles).not.toHaveBeenCalled()
      expect(fake().insertions).toEqual([])
    })

    it('attaches nothing with no page open or an empty clipboard', async () => {
      const onAttachFiles = vi.fn(async (_files: File[]) => [])
      const { rerender } = render(
        <EditorPane
          page={null}
          initialContent=""
          onChange={() => {}}
          onAttachFiles={onAttachFiles}
        />,
      )
      fireEvent.paste(screen.getByRole('main'), {
        clipboardData: clipboard([new File(['x'], 'x.png')]),
      })
      rerender(
        <EditorPane
          page={page}
          initialContent="x"
          onChange={() => {}}
          onAttachFiles={onAttachFiles}
        />,
      )
      await act(async () => {})
      fireEvent.paste(screen.getByRole('main'), { clipboardData: clipboard([]) })
      await act(async () => {})
      expect(onAttachFiles).not.toHaveBeenCalled()
    })

    it('inserts no link for a file whose copy failed', async () => {
      const onAttachFiles = vi.fn(async (_files: File[]) => ['assets/one.png'])
      render(
        <EditorPane
          page={page}
          initialContent="x"
          onChange={() => {}}
          onAttachFiles={onAttachFiles}
        />,
      )
      await act(async () => {})
      await act(async () => {
        fireEvent.paste(screen.getByRole('main'), {
          clipboardData: clipboard([
            new File(['1'], 'image.png', { type: 'image/png' }),
            new File(['2'], 'image.png', { type: 'image/png' }),
          ]),
        })
      })
      // Two files pasted, one copy landed: exactly one link, no placeholder for
      // the one that did not.
      expect(fake().insertions).toHaveLength(1)
    })
  })

  // The app applies a chord by asking the editor to replay it
  // (apply-shortcuts-on-click, design D8).
  describe('applyChord handle', () => {
    it('forwards the chord to the mounted adapter', async () => {
      const ref = createRef<EditorPaneHandle>()
      render(<EditorPane ref={ref} page={page} initialContent="v1" onChange={() => {}} />)
      await act(async () => {})
      expect(ref.current).not.toBeNull()
      act(() => {
        ref.current?.applyChord('Mod-b')
      })
      expect(fake().chords).toEqual(['Mod-b'])
    })

    it('reports false when no editor is mounted', async () => {
      const ref = createRef<EditorPaneHandle>()
      render(<EditorPane ref={ref} page={null} initialContent="" onChange={() => {}} />)
      await act(async () => {})
      expect(ref.current?.applyChord('Mod-b')).toBe(false)
    })
  })
})

// drag-references-into-editor: a row dragged from the sidebar names something
// the vault already holds, so the drop copies nothing and writes the reference
// where it was released (ADR-0023).
describe('EditorPane reference drop (drag-references-into-editor)', () => {
  function refTransfer(type: string, value: string): DataTransfer {
    const store = new Map([[type, value]])
    return {
      types: [...store.keys()],
      getData: (t: string) => store.get(t) ?? '',
      setData: (t: string, v: string) => void store.set(t, v),
      files: [],
      items: [],
      effectAllowed: 'none',
      dropEffect: 'none',
    } as unknown as DataTransfer
  }

  const asset = (path: string) => refTransfer('application/x-folio-asset', path)
  const pageRef = (name: string) => refTransfer('application/x-folio-page', name)

  it('inserts a link for a dragged asset at the drop point, copying nothing', async () => {
    const onAttachFiles = vi.fn()
    render(
      <EditorPane
        page={page}
        initialContent="x"
        onChange={() => {}}
        onAttachFiles={onAttachFiles}
      />,
    )
    await act(async () => {})
    const e = new Event('drop', { bubbles: true, cancelable: true })
    Object.assign(e, { dataTransfer: asset('assets/q3-report.pdf'), clientX: 40, clientY: 80 })
    screen.getByRole('main').dispatchEvent(e)
    await act(async () => {})
    expect(fake().insertions).toEqual(['[q3-report](assets/q3-report.pdf)'])
    expect(fake().insertionPoints).toEqual([{ left: 40, top: 80 }])
    expect(onAttachFiles).not.toHaveBeenCalled()
  })

  it('inserts an image for a dragged image asset', async () => {
    render(<EditorPane page={page} initialContent="x" onChange={() => {}} />)
    await act(async () => {})
    fireEvent.drop(screen.getByRole('main'), { dataTransfer: asset('assets/shot.png') })
    await act(async () => {})
    expect(fake().insertions).toEqual(['![shot](assets/shot.png)'])
  })

  it('inserts a reference token for a dragged page', async () => {
    render(<EditorPane page={page} initialContent="x" onChange={() => {}} />)
    await act(async () => {})
    fireEvent.drop(screen.getByRole('main'), { dataTransfer: pageRef('reading list') })
    await act(async () => {})
    expect(fake().insertions).toEqual(['#[[reading list]]'])
  })

  it('writes nothing when no page is open, and still prevents the default', async () => {
    render(<EditorPane page={null} initialContent="" onChange={() => {}} />)
    const drop = new Event('drop', { bubbles: true, cancelable: true })
    Object.assign(drop, { dataTransfer: asset('assets/shot.png') })
    screen.getByRole('main').dispatchEvent(drop)
    await act(async () => {})
    expect(drop.defaultPrevented).toBe(true)
    expect(screen.queryByRole('main')).toBeTruthy()
  })

  it('still takes the files path for a transfer that names no reference', async () => {
    const onAttachFiles = vi.fn(async () => ['assets/x.png'])
    render(
      <EditorPane
        page={page}
        initialContent="x"
        onChange={() => {}}
        onAttachFiles={onAttachFiles}
      />,
    )
    await act(async () => {})
    const file = new File(['x'], 'x.png', { type: 'image/png' })
    const dt = {
      files: [file],
      items: [{ kind: 'file', getAsFile: () => file }],
      types: [],
      getData: () => '',
    } as unknown as DataTransfer
    fireEvent.drop(screen.getByRole('main'), { dataTransfer: dt })
    await act(async () => {})
    expect(onAttachFiles).toHaveBeenCalled()
    expect(fake().insertions).toEqual(['![x](assets/x.png)'])
    // A dropped file carries the drop point too, not the caret (ADR-0023);
    // jsdom's drag init drops clientX/clientY, so the point is read through a
    // plain event where the coordinates survive.
    const e = new Event('drop', { bubbles: true, cancelable: true })
    Object.assign(e, { dataTransfer: dt, clientX: 12, clientY: 34 })
    screen.getByRole('main').dispatchEvent(e)
    await act(async () => {})
    expect(fake().insertionPoints).toEqual([
      { left: undefined, top: undefined },
      { left: 12, top: 34 },
    ])
  })

  it('writes nothing for an empty payload', async () => {
    render(<EditorPane page={page} initialContent="x" onChange={() => {}} />)
    await act(async () => {})
    fireEvent.drop(screen.getByRole('main'), { dataTransfer: asset('') })
    await act(async () => {})
    expect(fake().insertions).toEqual([])
  })

  it('marks a dragged row as a copy on dragover', async () => {
    render(<EditorPane page={page} initialContent="x" onChange={() => {}} />)
    await act(async () => {})
    const dt = asset('assets/shot.png')
    fireEvent.dragOver(screen.getByRole('main'), { dataTransfer: dt })
    expect(dt.dropEffect).toBe('copy')
  })
})
