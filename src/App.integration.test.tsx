import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import App from './App'
import styles from './components/JournalCalendar.module.css'
import sidebarStyles from './components/Sidebar.module.css'
import railStyles from './components/FolderRail.module.css'
import metaStyles from './components/MetaPanel.module.css'
import statusBarStyles from './components/StatusBar.module.css'
import { FakeFileHandle, buildTree, type FakeDirectoryHandle } from './vault/fakeHandle'
import { FileSystemVaultStorage } from './vault/fs'
import { dayLabel, monthYearLabel } from './components/months'
import { localDayString } from './vault/index'
import type { EditorAdapter } from './editor/editor'
import { COMPACT_QUERY } from './compact'
import { features } from './features'

// jsdom 30 has no <dialog> modal API, so `showModal()` cannot open the
// presentation dialog and role queries would treat it as hidden. Stub the two
// methods so the component's real open/close path runs.
Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
  configurable: true,
  writable: true,
  value(this: HTMLDialogElement) {
    this.setAttribute('open', '')
  },
})
Object.defineProperty(HTMLDialogElement.prototype, 'close', {
  configurable: true,
  writable: true,
  value(this: HTMLDialogElement) {
    this.removeAttribute('open')
  },
})

// Replace the real editor transport with FakeEditor for App-level tests
// (design D1). Instances are registered so tests can drive edits and assert
// what each page's editor was seeded with.
const editorInstances = vi.hoisted(() => ({ list: [] as EditorAdapter[] }))
vi.mock('./editor/codemirror', async () => {
  const { FakeEditor } = await import('./editor/fakeEditor')
  return {
    CodeMirrorAdapter: class extends FakeEditor {
      constructor() {
        super()
        editorInstances.list.push(this)
      }
    },
  }
})

// The board editor is lazily imported and mounts Excalidraw; App tests stub it
// (add-whiteboards). The stub records the scene it was handed and exposes a way
// to emit a change, so the pane switch and the save wiring are observable
// without the real canvas.
const boardInstances = vi.hoisted(() => ({
  list: [] as {
    scene: string
    token: string | null
    onChange: (scene: string) => void
  }[],
}))
vi.mock('./editor/boardView', () => ({
  BoardView: ({
    initialScene,
    boardToken,
    onChange,
  }: {
    initialScene: string
    boardToken: string | null
    onChange: (s: string) => void
  }) => {
    boardInstances.list.push({ scene: initialScene, token: boardToken, onChange })
    return <div data-testid="board-view" data-scene={initialScene} />
  },
}))

// The sheet viewer is lazily imported and loads @ypyl/opencell; App tests stub it
// (open-spreadsheets-in-app). The stub records the File it was handed so the
// route, read, and pane switch are observable without the viewer.
const sheetInstances = vi.hoisted(() => ({ list: [] as File[] }))
vi.mock('./editor/sheetView', () => ({
  SheetView: ({ file }: { file: File }) => {
    sheetInstances.list.push(file)
    return <div data-testid="sheet-view" data-name={file.name} />
  },
}))

// The HTML view is lazily imported and loads @ypyl/openhtml, so App tests stub
// it too (open-html-files-in-app): the mount point observes the gate, the
// route, and the file bytes without the viewer.
const htmlInstances = vi.hoisted(() => ({ list: [] as File[] }))
vi.mock('./editor/htmlView', () => ({
  HtmlView: ({ file }: { file: File }) => {
    htmlInstances.list.push(file)
    return <div data-testid="html-view" data-name={file.name} />
  },
}))

// The completion pool must be rebuilt when the index changes and never per
// keystroke or page switch (add-reference-autocomplete, design D2/D8). Counting
// candidateNames calls is the direct evidence, so the real implementation is
// wrapped rather than replaced.
const candidateCalls = vi.hoisted(() => ({ count: 0 }))
const fileCandidateCalls = vi.hoisted(() => ({ count: 0 }))
vi.mock('./vault/suggest', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./vault/suggest')>()
  return {
    ...actual,
    candidateNames: (...args: Parameters<typeof actual.candidateNames>) => {
      candidateCalls.count += 1
      return actual.candidateNames(...args)
    },
    // The destination pool carries the same budget (add-asset-references,
    // design D4): built when the graph changes, never per keystroke.
    fileCandidates: (...args: Parameters<typeof actual.fileCandidates>) => {
      fileCandidateCalls.count += 1
      return actual.fileCandidates(...args)
    },
  }
})

// The keyboard-shortcuts reference is static content wrapped in memo: it must
// re-render only when a surface's availability changes, never on an ordinary
// edit (AGENTS.md: the keystroke budget). displayKeys runs once per rendered key
// chip, so counting its calls is the direct evidence that the list re-rendered,
// exactly as candidateNames is for the completion pool.
const displayKeyCalls = vi.hoisted(() => ({ count: 0 }))
vi.mock('./components/shortcuts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./components/shortcuts')>()
  return {
    ...actual,
    displayKeys: (raw: string) => {
      displayKeyCalls.count += 1
      return actual.displayKeys(raw)
    },
  }
})

// The sidebar is memoized so a keystroke in the open page does not re-create a
// row per page in the vault (add-page-history, design D8). The calendar inside
// it is the render proxy: dayLabel runs once per rendered day cell, so counting
// its calls shows whether the sidebar re-rendered at all.
const dayLabelCalls = vi.hoisted(() => ({ count: 0 }))
vi.mock('./components/months', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./components/months')>()
  return {
    ...actual,
    dayLabel: (date: Date) => {
      dayLabelCalls.count += 1
      return actual.dayLabel(date)
    },
  }
})

// The seed handed to the editor is normalized once per pane, not per keystroke
// (AGENTS.md: the keystroke budget): normalizing copies and scans the whole
// document, so counting the calls is the direct evidence that typing does not
// pay for it.
const trailingCalls = vi.hoisted(() => ({ count: 0 }))
vi.mock('./vault/trailing', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./vault/trailing')>()
  return {
    withTrailingBlankLine: (text: string) => {
      trailingCalls.count += 1
      return actual.withTrailingBlankLine(text)
    },
    // The elsewhere-edit signal's compare (warn-a-dirty-page-changed-elsewhere)
    // passes through untouched: it is what keeps the seed's budget separate
    // from the detector's, and counting it here would blur the one number this
    // mock exists to hold.
    samePageText: actual.samePageText,
  }
})

// The app-icon badge is a browser API with no observable DOM (add-reminders,
// design D8), so the count it is handed is recorded here: the reminder badge's
// behavior (hide-a-ticked-reminder-from-the-badge) is exactly that number.
const badgeCalls = vi.hoisted(() => ({ counts: [] as number[] }))
vi.mock('./badge', () => ({
  syncAppBadge: (count: number) => {
    badgeCalls.counts.push(count)
  },
}))

// The calendar only renders one month and the app opens today's journal, so the
// suite is time-sensitive. Freeze Date (only Date, not timers: waitFor and the
// debounced save stay real) to the fixture's month, or the suite goes red the
// moment the wall clock leaves September 2026.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 8, 15))
  localStorage.clear()
})
afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
})

type FakeView = EditorAdapter & {
  content: string
  blocks: { type: string; html: string }[]
  setContents: string[]
  insertions: string[]
  appends: string[]
  chords: string[]
  highlights: number[][]
  focuses: number
  emitChange: (markdown: string) => void
  emitReferenceClick: (target: string, kind?: 'page' | 'board') => void
  suggest: (query: string) => import('./vault/suggest').Suggestion[]
  suggestFiles: (query: string, onlyImages: boolean) => import('./vault/suggest').Suggestion[]
}

// The most recently mounted editor instance.
const editor = () => editorInstances.list[editorInstances.list.length - 1] as FakeView

const pane = () => screen.getByRole('main')

// Page rows live in the Pages section, so a row query says which section it
// means. Sections are `details` elements whose summary carries the title.
const section = (title: string, root: HTMLElement = document.body) =>
  within((within(root).getByText(title) as HTMLElement).closest('details') as HTMLElement)
const filesSection = () => section('Files', document.getElementById('sidebar-pane') as HTMLElement)

/** The Links section, opened so its rows are reachable (collapse-links-by-
 *  default closes it on open; one accordion replaced Backlinks and
 *  Forwardlinks). */
const links = () => {
  const el = (within(document.body).getByText('Links') as HTMLElement).closest(
    'details',
  ) as HTMLDetailsElement
  el.open = true
  return within(el)
}

/** The fixture vault's pages directory: pages live under `pages/`. */
const pagesDir = (tree: FakeDirectoryHandle) => tree.children.get('pages') as FakeDirectoryHandle

/** The paths a `write` spy saw outside the app's own `.folio/` state. The
 *  session trace writes a log line for the session itself, so a test asserting
 *  that an action wrote nothing means "no note, board, or file in the vault",
 *  not "no log" (release-the-session-trace). */
const vaultWrites = (write: { mock: { calls: unknown[][] } }) =>
  write.mock.calls.map(([path]) => path).filter((path) => !String(path).startsWith('.folio/'))

// Test fixture: the former mock-vault content lifted into real .md files
// (the promised scan/index fixture). 5 pages + 3 journals = 8 files.
const PAGES = {
  'Welcome.md':
    'This is Folio, a lightweight way to work with a folder of Markdown notes.' +
    'The folder is your library; this app is just a window over it.\n\n' +
    'Open a note from the sidebar, or read the #Inbox to see what arrived.\n\n#notes #intro',
  'Inbox.md':
    'A place to drop thoughts before they find a home.\n\n' +
    '- Review the #Reading list\n- Draft a project page for #Folio\n\n#inbox #capture',
  'Ideas.md':
    'Half-formed thoughts worth keeping.\n\n' +
    '- #Folio could show daily notes in a calendar\n' +
    '- Backlinks make old notes resurface naturally\n- A #word is just a link to a page\n\n#ideas',
  'Folio.md':
    'Notes on building Folio itself.\n\n' +
    'Design principles live in the #architecture notes. The whole vault is a folder of Markdown files - no backend, no database.\n\n' +
    'See #Ideas for what might come next, and #Welcome to start again.',
  'Reading.md':
    'A running list of things to read.\n\n' +
    '- Essays on plain text and durable notes\n- Local-first software, why it matters\n\n#reading #[[reading list]]',
}

const FIXTURE = {
  pages: PAGES,
  journals: {
    '2026-09-02.md': 'Started a fresh vault. First note: #Welcome.',
    '2026-09-03.md': 'Sketching how backlinks should behave. Added to #Ideas.',
    '2026-09-04.md': 'Built the shell. Next: make it navigable. Noted #architecture.',
  },
}

async function openFixture(
  tree: FakeDirectoryHandle = buildTree(FIXTURE),
): Promise<FakeDirectoryHandle> {
  tree.name = 'notes'
  vi.stubGlobal(
    'showDirectoryPicker',
    vi.fn(async () => tree as unknown as FileSystemDirectoryHandle),
  )
  fireEvent.click(await screen.findByRole('button', { name: 'Add folder' }))
  editorInstances.list.length = 0 // fresh editors per test
  // The folder opens onto today's journal (journal-home). Wait for that
  // auto-open to land before handing control back: a click that arrives inside
  // its window is overwritten by the pending effect, and the test then inspects
  // the journal's editor instead of the page it just opened.
  await waitFor(() => expect(editor()).toBeTruthy())
  return tree
}

/** Open the search spotlight with its chord and return its input
 *  (replace-header-with-spotlight: search is a modal, not a header field).
 *  While the spotlight is already open the chord is a no-op and the same input
 *  is returned, so a call site can use it as "get (or open) the search". */
function searchInput(): HTMLInputElement {
  fireEvent.keyDown(document, { key: 'k', ctrlKey: true })
  return screen.getByLabelText('Search notes') as HTMLInputElement
}

/** The search spotlight's listbox, scoped so option queries do not also see the
 *  reminder form's control options (add-reminders). */
const searchOptions = () => within(screen.getByRole('dialog', { name: 'Search' }))

describe('application shell', () => {
  it('renders the shell chrome with the open-a-folder empty state', async () => {
    // The open-folder hint is the supported-browser case: stub the picker the
    // shell is gated on (warn-unsupported-browser).
    vi.stubGlobal('showDirectoryPicker', vi.fn())
    try {
      render(<App />)
      screen.getByRole('button', { name: 'Folio, go home' })
      screen.getByRole('button', { name: 'Open search' })
      screen.getByText('Journal')
      screen.getByText('Files')
      screen.getByText('Links')
      // Restore resolves async; once no folder is present the hint settles.
      await screen.findByText('Open a folder to begin.')
      screen.getByRole('button', { name: 'Add folder' })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('states the browser requirement and offers no add control without a picker', async () => {
    // No stub: jsdom has no `showDirectoryPicker`, which is the Firefox and
    // Safari case (warn-unsupported-browser).
    expect('showDirectoryPicker' in window).toBe(false)
    render(<App />)
    await screen.findByText('Chrome, Edge, or Brave required')
    screen.getByText(/File System Access API/)
    // No control promises the action the browser cannot perform, and the
    // instruction it replaces is gone. The guided demo needs no folder, so it
    // is still offered (add-guided-demo).
    expect(screen.queryByRole('button', { name: 'Add folder' })).toBeNull()
    expect(screen.queryByText('Open a folder to begin.')).toBeNull()
    screen.getByRole('button', { name: 'Open the guided demo' })
    // The rail keeps its column so the shell's panes stay aligned.
    screen.getByRole('navigation', { name: 'Open folders' })
  })
})

describe('the guided demo (add-guided-demo)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const openDemo = async () => {
    render(<App />)
    await screen.findByRole('button', { name: 'Open the guided demo' })
    // The suite accumulates editor instances; reset before the demo mounts so
    // `editor()` is this test's editor, not a leftover from the previous one.
    editorInstances.list.length = 0
    fireEvent.click(screen.getByRole('button', { name: 'Open the guided demo' }))
    await waitFor(() => expect(editor().content).toContain('Welcome to the Folio demo'))
  }

  it('opens without a folder picker and lands on the guide table of contents', async () => {
    // No stub: jsdom has no showDirectoryPicker, which is the Firefox and
    // Safari case. The demo is virtual, so it still opens.
    expect('showDirectoryPicker' in window).toBe(false)
    await openDemo()

    expect(editor().content).toContain('## Table of contents')
    expect(editor().content).toContain('#[[Links and backlinks]]')
    expect(editor().content).toContain('#Presenting')
    // The session-only rule is visible, not only a paragraph in the page.
    screen.getByText('Changes last for this session and are never saved to your disk.')

    // The rail lists it as a demo and marks it active; the status bar names it.
    const rail = within(document.getElementById('folder-rail')!)
    const entry = rail.getByRole('button', { name: 'Open the demo vault' })
    expect(entry.getAttribute('aria-current')).toBe('page')
    screen.getByText('Demo vault')

    // Files lists the guide's pages, and the calendar marks the seeded days.
    filesSection().getByRole('button', { name: 'References' })
    screen.getByRole('button', { name: 'September 14, 2026' })
  })

  it('does not show the demo notice for a real folder', async () => {
    render(<App />)
    await openFixture()
    expect(
      screen.queryByText('Changes last for this session and are never saved to your disk.'),
    ).toBeNull()
  })

  it("writes today's reminders into the journal when Today opens", async () => {
    await openDemo()
    fireEvent.click(screen.getByRole('button', { name: 'Today' }))

    await waitFor(() => expect(editor().content).toContain('# 2026-09-15'))
    await waitFor(() => expect(editor().content).toContain('- [ ] #[[Water the plants]]'))
    expect(editor().content).toContain('- [ ] #[[Weekly review]]')
  })

  it('is session-only: closing and reopening starts from the seed', async () => {
    await openDemo()
    editor().emitChange('# Welcome to the Folio demo\n\nEdited in this session.')
    fireEvent.click(
      within(document.getElementById('folder-rail')!).getByRole('button', {
        name: 'Close folder Demo vault',
      }),
    )
    await screen.findByText(/You can still open the guided demo/)

    editorInstances.list.length = 0
    fireEvent.click(screen.getByRole('button', { name: 'Open the guided demo' }))
    await waitFor(() => expect(editor().content).toContain('Welcome to the Folio demo'))
    expect(editor().content).not.toContain('Edited in this session.')
  })
})

describe('the brand screen introduction (add-landing-page-info)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('describes the app and names where the tour is taken', async () => {
    vi.stubGlobal('showDirectoryPicker', vi.fn())
    render(<App />)
    await screen.findByText('Open a folder to begin.')

    screen.getByText(/Folio is a local-first notes app/)
    // simplify-the-brand-screen: the facts are a labeled row, not a sentence.
    const facts = within(document.querySelector('[data-tour="editor"]') as HTMLElement)
    expect(facts.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Pages & journalsPlain Markdown files',
      'Wiki links#word or #[[Page]]',
      'Whiteboards#!board',
    ])
    // add-issue-report-note: the repository area says where issues go.
    screen.getByText(/Found a bug or have a feature request\?/)

    // The tour is the demo's (tour-lives-in-the-demo): the brand screen names
    // it and offers no control that opens it.
    screen.getByText(/the tour starts from the \? at the bottom of the left rail/)
    expect(screen.queryByRole('button', { name: 'Take the tour' })).toBeNull()
    expect(screen.queryByRole('dialog', { name: 'App tour' })).toBeNull()
  })
})

describe('navigation over the real index', () => {
  it('lists vault pages and journal entries from the open folder', async () => {
    render(<App />)
    await openFixture()
    await screen.findByRole('button', { name: 'Welcome' })
    screen.getByRole('button', { name: 'Reading' })
    // Journal days appear as marked calendar cells, not rows.
    screen.getByRole('button', { name: 'September 2, 2026' })
    screen.getByRole('button', { name: 'September 4, 2026' })
    vi.unstubAllGlobals()
  })

  it("opens today's journal when a folder is opened", async () => {
    render(<App />)
    const tree = await openFixture()
    // The journal is the home (journal-home): opening a folder lands on
    // today's note — blank here, since the fixture has no file for today —
    // seeded from nothing, and merely opening creates no file (the
    // unmaterialized-pages rule).
    await waitFor(() => expect(editor().setContents[0]).toBe('\n'))
    expect(within(pane()).queryByText('Your notes appear here.')).toBeNull()
    const today = new Date()
    const cell = screen.getByRole('button', {
      name: dayLabel(today),
    })
    expect(cell.getAttribute('aria-current')).toBe('date')
    const journalsDir = tree.children.get('journals') as FakeDirectoryHandle
    expect(journalsDir.children.size).toBe(3) // 2026-09-02..04 only
    vi.unstubAllGlobals()
  })

  it("counts the folder's notes, not everything the folder holds", async () => {
    render(<App />)
    // Assets and boards are files, not notes: the count leaves them out, and it
    // is the same number the pre-index count reports
    // (count-the-folders-notes-in-the-status-bar).
    await openFixture(
      buildTree({
        ...FIXTURE,
        assets: { 'chart.png': 'binary' },
        boards: { 'Plan.excalidraw': '{}' },
      }),
    )
    await screen.findByTitle('notes (8 notes)')
    vi.unstubAllGlobals()
  })

  it('clicking a page row opens it and marks it active', async () => {
    render(<App />)
    await openFixture()
    const row = await screen.findByRole('button', { name: 'Welcome' })
    fireEvent.click(row)
    expect(screen.queryByText('Your notes appear here.')).toBeNull()
    // The pane shows only the file content: no title heading, editor seeded.
    expect(within(pane()).queryByRole('heading', { level: 1 })).toBeNull()
    await waitFor(() => expect(editor().setContents[0]).toContain('Open a note from the sidebar'))
    expect(row.getAttribute('aria-current')).toBe('page')
    vi.unstubAllGlobals()
  })

  it('clicking a journal entry opens it like a page', async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'September 3, 2026' }))
    expect(within(pane()).queryByRole('heading', { level: 1 })).toBeNull()
    await waitFor(() =>
      expect(editor().setContents[0]).toContain('Sketching how backlinks should behave'),
    )
    vi.unstubAllGlobals()
  })

  it('typing into the auto-opened today note materializes it on save', async () => {
    render(<App />)
    const tree = await openFixture()
    await waitFor(() => expect(editor().setContents[0]).toBe('\n'))
    const journalsDir = tree.children.get('journals') as FakeDirectoryHandle
    const today = new Date()
    const date = `${today.getFullYear()}-${`${today.getMonth() + 1}`.padStart(2, '0')}-${`${today.getDate()}`.padStart(2, '0')}`
    expect(journalsDir.children.get(`${date}.md`)).toBeUndefined()
    // The blank today page reads as a brand-new page; the first save
    // materializes journals/<today>.md (journal-home unmaterialized rule).
    editor().emitChange('Started the day in the journal.')
    const status = await screen.findByRole('status')
    expect(status.textContent).toBe('New page: created on first save')
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull(), { timeout: 3000 })
    const file = journalsDir.children.get(`${date}.md`) as FakeFileHandle
    expect(await (await file.getFile()).text()).toBe('Started the day in the journal.\n\n')
    vi.unstubAllGlobals()
  })

  it('clicking a second row swaps content and moves the active marker', async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Reading' }))
    expect(within(pane()).queryByRole('heading', { level: 1 })).toBeNull()
    await waitFor(() =>
      expect(editor().setContents[0]).toContain('A running list of things to read'),
    )
    expect(
      filesSection().getByRole('button', { name: 'Reading' }).getAttribute('aria-current'),
    ).toBe('page')
    // Only the open page is marked: the other row keeps its plain state.
    expect(
      filesSection().getByRole('button', { name: 'Welcome' }).getAttribute('aria-current'),
    ).toBeNull()
    vi.unstubAllGlobals()
  })

  it("meta panel lists the open page's backlinks and forwardlinks", async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Folio' }))

    const meta = () => screen.getByRole('complementary', { name: 'Page sidebar' })
    // Folio is referenced by Inbox and Ideas; it references architecture
    // (dangling, dimmed), Ideas, and Welcome.
    await waitFor(() => expect(within(meta()).getByRole('button', { name: 'Inbox' })).toBeTruthy())
    // Ideas appears in both Folio's backlinks and forwardlinks, so expect at
    // least one row.
    expect(within(meta()).getAllByRole('button', { name: 'Ideas' }).length).toBeGreaterThan(0)
    // Forwardlinks: real target Welcome + dangling architecture (dimmed).
    expect(within(meta()).getByRole('button', { name: 'Welcome' })).toBeTruthy()
    const dimmed = within(meta()).getByRole('button', { name: 'architecture' })
    expect(dimmed.className).toContain('dimmed')
    vi.unstubAllGlobals()
  })

  it('orders backlinks by last-edited, with a path tiebreak', async () => {
    const tree = buildTree({
      pages: {
        'Topic.md': 'The topic.',
        'Alpha.md': 'See #Topic.',
        'Zeta.md': 'Also #Topic.',
        'Recent.md': 'Newest #Topic.',
      },
    })
    const pages = pagesDir(tree)
    const at = (name: string, mtime: number) => {
      const file = pages.children.get(name) as FakeFileHandle
      file.lastModified = mtime
    }
    // Alpha and Zeta tie, so the path tiebreak decides; Recent is newest and
    // leads despite sorting last alphabetically.
    at('Alpha.md', 100)
    at('Zeta.md', 100)
    at('Recent.md', 200)

    render(<App />)
    await openFixture(tree)
    fireEvent.click(await screen.findByRole('button', { name: 'Topic' }))
    await waitFor(() =>
      expect(section('Links').getByRole('button', { name: 'Recent' })).toBeTruthy(),
    )
    const labels = section('Links')
      .getAllByRole('button')
      .map((b) => b.textContent)
    expect(labels).toEqual(['inRecent', 'inAlpha', 'inZeta'])
    vi.unstubAllGlobals()
  })

  it('lists forwardlinks in the order the page references them', async () => {
    const tree = buildTree({
      pages: {
        'Hub.md': 'See #Zulu then #Alpha.',
        'Zulu.md': 'Zulu.',
        'Alpha.md': 'Alpha.',
      },
    })
    render(<App />)
    await openFixture(tree)
    fireEvent.click(await screen.findByRole('button', { name: 'Hub' }))
    const forward = links()
    await forward.findByRole('button', { name: 'Zulu' })
    // Document order, not alphabetical: Zulu is referenced first (each `out`).
    expect(forward.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'outZulu',
      'outAlpha',
    ])
    vi.unstubAllGlobals()
  })

  it("lists a page's files as assets then boards, each in appearance order", async () => {
    boardInstances.list.length = 0
    const tree = buildTree({
      pages: { 'Hub.md': 'See #!Migration then [report](assets/q3-report.pdf).' },
      boards: { 'Migration.excalidraw': '{}' },
      assets: { 'q3-report.pdf': 'pdf' },
    })
    render(<App />)
    await openFixture(tree)
    fireEvent.click(await screen.findByRole('button', { name: 'Hub' }))
    const forward = links()
    await forward.findByRole('button', { name: 'q3-report.pdf' })
    // The Links list holds the page's files — assets first, then boards, both
    // in document order, so a board named before an asset still follows it —
    // each badged by kind (merge-link-sections).
    expect(forward.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'aq3-report.pdf',
      'bMigration.excalidraw',
    ])
  })

  it("references list the open page's files and open them without leaving the page", async () => {
    const tree = buildTree({
      pages: { 'Report.md': 'Started the report: [Q3 report](assets/q3-report.pdf).' },
      journals: { '2026-09-02.md': 'start' },
      assets: { 'q3-report.pdf': 'pdf bytes' },
    })
    // The open gesture hands the bytes to a new window (ADR-0021); stubbed so
    // the test can see the window was filled without a browser to open one.
    const tab = { opener: null, location: { href: '' }, close: vi.fn() }
    const opened = vi.fn(() => tab)
    vi.stubGlobal('open', opened)

    render(<App />)
    await openFixture(tree)
    fireEvent.click(await screen.findByRole('button', { name: 'Report' }))

    // The file is listed in the one Links list, named for the file, and is not
    // dimmed: an asset row exists only for a file the vault holds.
    const forward = links()
    const row = await forward.findByRole('button', { name: 'q3-report.pdf' })
    expect(row.className).not.toContain('dimmed')
    expect(row.getAttribute('aria-current')).toBeNull()
    // The file row is in the list, so the list is not empty.
    expect(forward.queryByText('No links yet.')).toBeNull()

    fireEvent.click(row)
    await waitFor(() => expect(opened).toHaveBeenCalledTimes(1))
    expect(tab.location.href).toMatch(/^blob:/)
    // Opening a file is not navigation: the same page is still open.
    expect(editor().setContents[0]).toContain('Started the report')
    vi.unstubAllGlobals()
  })

  it("lists the vault's files in the sidebar and opens one from there", async () => {
    const tree = buildTree({
      pages: { 'Report.md': 'no references here' },
      journals: { '2026-09-02.md': 'start' },
      assets: { 'q3-report.pdf': 'pdf bytes', 'shot.png': 'png bytes' },
    })
    const tab = { opener: null, location: { href: '' }, close: vi.fn() }
    const opened = vi.fn(() => tab)
    vi.stubGlobal('open', opened)

    render(<App />)
    await openFixture(tree)

    // Path-ordered, labelled by the path inside assets/. The asset rows trail
    // the page rows and carry an `a` badge.
    const rows = filesSection()
      .getAllByRole('button')
      .map((b) => b.textContent)
    expect(rows).toEqual(['Report', 'aq3-report.pdf', 'ashot.png'])

    // The Files section is open by default, so its rows are reachable.
    const sidebar = document.getElementById('sidebar-pane') as HTMLElement
    const files = [...sidebar.querySelectorAll('details')].find(
      (d) => d.querySelector('summary')?.textContent === 'Files',
    ) as HTMLDetailsElement
    expect(files.hasAttribute('open')).toBe(true)

    fireEvent.click(filesSection().getByRole('button', { name: 'shot.png' }))
    await waitFor(() => expect(opened).toHaveBeenCalledTimes(1))
    expect(tab.location.href).toMatch(/^blob:/)
    vi.unstubAllGlobals()
  })

  it('orders the Files listing pages, then boards, then assets', async () => {
    render(<App />)
    const tree = buildTree({
      pages: { 'Log.md': 'no references here' },
      boards: { 'sprint-14.excalidraw': '{}', 'kitchen.excalidraw': '{}' },
      assets: { 'shot.png': 'png bytes', 'q3-report.pdf': 'pdf bytes' },
    })
    await openFixture(tree)
    await screen.findByRole('button', { name: 'Log' })
    // Pages lead (one here), then boards in path order (each `b`-badged), then
    // assets in path order (each `a`-badged).
    const titles = filesSection()
      .getAllByRole('button')
      .map((b) => b.textContent)
    expect(titles).toEqual([
      'Log',
      'bkitchen.excalidraw',
      'bsprint-14.excalidraw',
      'aq3-report.pdf',
      'ashot.png',
    ])
    vi.unstubAllGlobals()
  })

  it('keeps placeholder copy while no page is open', async () => {
    render(<App />)
    await openFixture()
    // Wait for the vault to be fully open and indexed before returning home:
    // the open flow is async, and a home click that races it re-triggers
    // indexing (skeletons), not the settled state this test targets.
    await screen.findByRole('button', { name: 'Welcome' })
    // Return home (brand): no active folder, no page open, and not indexing —
    // the meta panel falls back to its placeholder copy (indexing-loading-
    // state only swaps in skeleton rows while a folder's index builds).
    fireEvent.click(screen.getByRole('button', { name: 'Folio, go home' }))
    await screen.findByText('Links appear once a page is open.')
    vi.unstubAllGlobals()
  })

  it('seeds the editor with the open page content (reference tokens intact)', async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    const fake = editor()
    // The editor is seeded with the page's Markdown; reference tokens stay
    // literal text in the document (the badge is a decoration, not a node).
    await waitFor(() => expect(fake.setContents[0]).toContain('#Inbox'))
    expect(fake.setContents[0]).toContain('This is Folio')
    vi.unstubAllGlobals()
  })
})

describe('auto-save (page-editing spec)', () => {
  it('type -> pause -> save writes through and clears the indicator', async () => {
    render(<App />)
    const tree = await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    editor().emitChange('edited welcome body')

    const status = await screen.findByRole('status')
    expect(status.textContent).toBe('Unsaved changes')

    // After the ~1s debounce the file is written and the indicator clears.
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull(), { timeout: 3000 })
    const file = pagesDir(tree).children.get('Welcome.md') as FakeFileHandle
    expect(await (await file.getFile()).text()).toBe('edited welcome body\n\n')
    vi.unstubAllGlobals()
  })

  it('keeps the same editor and its text across two saves', async () => {
    render(<App />)
    const tree = await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    // Wait for this page's editor to be seeded before typing: opening a page
    // remounts the pane, and a change that reaches the previous page's editor
    // first is a race the real UI cannot produce (the caret is in the new one).
    await waitFor(() => expect(editor().content).toContain('This is Folio'))
    const open = editor()

    open.emitChange('first save')
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull(), { timeout: 3000 })
    // A save republishes the index; it must not remount the pane or reseed it.
    expect(editor()).toBe(open)
    expect(open.content).toBe('first save')

    editor().emitChange('second save')
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull(), { timeout: 3000 })
    expect(editor()).toBe(open)
    const file = pagesDir(tree).children.get('Welcome.md') as FakeFileHandle
    expect(await (await file.getFile()).text()).toBe('second save\n\n')
    vi.unstubAllGlobals()
  })

  it('leaving a page before the save keeps the draft and restores it on return', async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    editor().emitChange('draft of welcome')
    fireEvent.click(await screen.findByRole('button', { name: 'Reading' }))
    // Welcome now sits in the trail too, so name the Pages row.
    fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))

    // The fresh Welcome editor mounts with the draft, not the indexed content.
    const reopened = editor()
    await waitFor(() => expect(reopened.setContents[0]).toBe('draft of welcome\n\n'))
    vi.unstubAllGlobals()
  })

  it('does not re-normalize the seed on a keystroke (keystroke budget)', async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(editor().content).toContain('This is Folio'))

    const before = trailingCalls.count
    await act(async () => {
      editor().emitChange('a')
    })
    await act(async () => {
      editor().emitChange('ab')
    })
    // The pump is App re-rendering for the indicator, which it must do: the seed
    // is what must not be rebuilt, because the pane never reads it again.
    await waitFor(() => expect(screen.getByText('Unsaved changes')).toBeTruthy())
    expect(trailingCalls.count).toBe(before)
    vi.unstubAllGlobals()
  })

  it('flushes pending edits on two pages before switching folders', async () => {
    render(<App />)
    const tree = await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    editor().emitChange('first page')
    fireEvent.click(await screen.findByRole('button', { name: 'Reading' }))
    editor().emitChange('second page')

    // Switch folders before the ~1s debounce fires: the old folder's writer
    // holds two pending pages and must hand both to disk.
    const home = buildTree({ pages: { 'b.md': 'b' } })
    home.name = 'Home'
    vi.stubGlobal(
      'showDirectoryPicker',
      vi.fn(async () => home as unknown as FileSystemDirectoryHandle),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Add folder' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Open folder Home' }))

    const welcome = pagesDir(tree).children.get('Welcome.md') as FakeFileHandle
    const reading = pagesDir(tree).children.get('Reading.md') as FakeFileHandle
    await waitFor(async () => {
      expect(await (await reading.getFile()).text()).toBe('second page\n\n')
    })
    expect(await (await welcome.getFile()).text()).toBe('first page\n\n')
    vi.unstubAllGlobals()
  })

  it('a failed save keeps the page dirty and re-arms on the next edit', async () => {
    render(<App />)
    const tree = await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    // Fail the page's own writable, so the trace's log write is not the one
    // rejected (release-the-session-trace).
    const file = pagesDir(tree).children.get('Welcome.md') as FakeFileHandle
    const writable = file.createWritable
    file.createWritable = async () => {
      throw new DOMException('denied', 'SecurityError')
    }

    editor().emitChange('first edit')
    await screen.findByText('Save failed', {}, { timeout: 3000 })
    expect(editor()).toBeTruthy()

    file.createWritable = writable
    editor().emitChange('second edit')
    // The re-armed edit shows as dirty before it saves. Observing that status
    // first is what makes the wait below wait: on its own, "no status" is also
    // true before React has rendered the edit, so it could pass on a clean pane
    // and the file assertion would then read the pre-edit content.
    const retry = await screen.findByRole('status')
    expect(retry.textContent).toBe('Unsaved changes')
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull(), { timeout: 3000 })
    expect(await (await file.getFile()).text()).toBe('second edit\n\n')
    vi.unstubAllGlobals()
  })

  it('flushes a pending edit before switching folders, so nothing is lost', async () => {
    render(<App />)
    const tree = await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    editor().emitChange('flush before switch')

    // Switch folders before the ~1s debounce fires: the old folder's writer must
    // hand its pending edit to disk, not drop it.
    const home = buildTree({ pages: { 'b.md': 'b' } })
    home.name = 'Home'
    vi.stubGlobal(
      'showDirectoryPicker',
      vi.fn(async () => home as unknown as FileSystemDirectoryHandle),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Add folder' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Open folder Home' }))

    await waitFor(async () => {
      const file = pagesDir(tree).children.get('Welcome.md') as FakeFileHandle
      expect(await (await file.getFile()).text()).toBe('flush before switch\n\n')
    })
    vi.unstubAllGlobals()
  })
})

describe('an edit made outside the app (vault spec)', () => {
  it("shows the folder's text on the open page and writes nothing", async () => {
    const write = vi.spyOn(FileSystemVaultStorage.prototype, 'write')
    try {
      render(<App />)
      const tree = await openFixture()
      fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
      await waitFor(() => expect(editor().setContents[0]).toContain('This is Folio'))
      const stale = editor()

      // Another tool rewrites the file while the tab is open. The window
      // regaining focus is what makes the app read the folder again, and the
      // index then holds the new text.
      const file = pagesDir(tree).children.get('Welcome.md') as FakeFileHandle
      await act(async () => {
        await file.writeContent('# Rewritten outside the app\n')
      })
      await act(async () => {
        window.dispatchEvent(new Event('focus'))
      })

      // The pane is re-seeded from the folder rather than left on the old text,
      // and taking the folder's text writes nothing.
      await waitFor(() => expect(editor()).not.toBe(stale))
      await waitFor(() => expect(editor().setContents[0]).toBe('# Rewritten outside the app\n\n'))
      expect(vaultWrites(write)).toEqual([])

      // Typing now carries the folder's text: the external edit survives.
      editor().emitChange('# Rewritten outside the app\n\nA local line\n\n')
      await waitFor(() => expect(screen.getByText('Unsaved changes')).toBeTruthy())
      await waitFor(() => expect(screen.queryByRole('status')).toBeNull(), { timeout: 3000 })
      expect(await (await file.getFile()).text()).toBe(
        '# Rewritten outside the app\n\nA local line\n\n',
      )
    } finally {
      write.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it("keeps the reader's unsaved draft when the same page changed outside", async () => {
    render(<App />)
    const tree = await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(editor().setContents[0]).toContain('This is Folio'))
    const open = editor()

    // An unsaved edit is in the pane while the file changes underneath it.
    open.emitChange('mine, still unsaved')
    const file = pagesDir(tree).children.get('Welcome.md') as FakeFileHandle
    await act(async () => {
      await file.writeContent('theirs\n')
    })
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })

    // The pane is not remounted and the draft is intact: the reader's text is
    // the one being edited, so it is never replaced under their caret.
    await act(async () => {})
    expect(editor()).toBe(open)
    expect(editor().content).toBe('mine, still unsaved')
    vi.unstubAllGlobals()
  })

  it('opens a page the index has not seen instead of showing it blank', async () => {
    const write = vi.spyOn(FileSystemVaultStorage.prototype, 'write')
    try {
      render(<App />)
      const tree = await openFixture(
        buildTree({ pages: { 'Draft.md': 'See #Ghost for the rest.' } }),
      )
      fireEvent.click(await screen.findByRole('button', { name: 'Draft' }))
      await waitFor(() => expect(editor().content).toContain('See'))

      // Another tool creates the file after the scan, so the index still
      // believes the path holds nothing.
      pagesDir(tree).children.set(
        'Ghost.md',
        new FakeFileHandle('Ghost.md', 'Written by another tool\n'),
      )
      const stale = editor()
      fireEvent.click(links().getByRole('button', { name: 'Ghost' }))

      // The page is shown with the file's text, not blank, and nothing was
      // written over it.
      await waitFor(() => expect(editor()).not.toBe(stale))
      await waitFor(() => expect(editor().setContents[0]).toBe('Written by another tool\n\n'))
      expect(vaultWrites(write)).toEqual([])
    } finally {
      write.mockRestore()
      vi.unstubAllGlobals()
    }
  })
})

describe('the elsewhere-edit signal (warn-a-dirty-page-changed-elsewhere)', () => {
  /** Open Welcome, make an unsaved edit, and change the file underneath it.
   *  Returns the file handle, after the focus-triggered scan has published the
   *  new disk text. The signal is shipped (release-the-elsewhere-edit-signal),
   *  so no switch is flipped: the flow is the one a user runs. */
  async function dirtyDraftOverAnOutsideEdit() {
    const tree = await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(editor().setContents[0]).toContain('This is Folio'))
    editor().emitChange('mine, still unsaved')
    const file = pagesDir(tree).children.get('Welcome.md') as FakeFileHandle
    await act(async () => {
      await file.writeContent('theirs\n')
    })
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    return file
  }

  it('names the conflict on the bar, and taking the disk text writes nothing', async () => {
    const write = vi.spyOn(FileSystemVaultStorage.prototype, 'write')
    try {
      render(<App />)
      const file = await dirtyDraftOverAnOutsideEdit()

      // The bar names the file's change instead of the plain unsaved line, and
      // the label is the control that takes the file's text back.
      const control = await screen.findByRole('button', {
        name: 'Edited elsewhere, take the version on disk',
      })
      expect(control.textContent).toBe('Edited elsewhere')
      fireEvent.click(control)

      // The pane is re-seeded from the folder, the draft reads clean, and
      // nothing was written: taking the disk text is a read, not a save.
      await waitFor(() => expect(editor().setContents.at(-1)).toBe('theirs\n\n'))
      await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
      expect(vaultWrites(write)).toEqual([])
      expect(await (await file.getFile()).text()).toBe('theirs\n')
    } finally {
      write.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('clears once the user\u2019s own save lands, keeping their text', async () => {
    render(<App />)
    const file = await dirtyDraftOverAnOutsideEdit()
    await screen.findByText('Edited elsewhere')

    // The user keeps typing, so their save overwrites the outside edit and the
    // signal clears with it: the warning never outlives the fact it named.
    editor().emitChange('mine, and saved')
    await waitFor(() => expect(screen.queryByText('Edited elsewhere')).toBeNull(), {
      timeout: 3000,
    })
    expect(await (await file.getFile()).text()).toBe('mine, and saved\n\n')
    vi.unstubAllGlobals()
  })
})

describe('reloading the open page from disk (reload-the-open-page-from-disk)', () => {
  it('shows the file text a focused tab had not read, and writes nothing', async () => {
    const write = vi.spyOn(FileSystemVaultStorage.prototype, 'write')
    try {
      render(<App />)
      const tree = await openFixture()
      fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
      await waitFor(() => expect(editor().content).toContain('This is Folio'))

      // Another tool edits the file while the tab stays focused: no scan runs,
      // so the pane and the index both still hold the old text.
      const file = pagesDir(tree).children.get('Welcome.md') as FakeFileHandle
      await act(async () => {
        await file.writeContent('written outside\n')
      })
      expect(editor().content).toContain('This is Folio')

      // The control sits in the bar's path group, named for the file it reads.
      fireEvent.click(screen.getByRole('button', { name: 'Reload Welcome.md from disk' }))
      await waitFor(() => expect(editor().content).toBe('written outside\n\n'))
      // The page reads clean, and taking the file's text is a read, not a save.
      await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
      expect(await (await file.getFile()).text()).toBe('written outside\n')
      expect(vaultWrites(write)).toEqual([])
    } finally {
      write.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('brings the reloaded page\u2019s references with it', async () => {
    render(<App />)
    const tree = await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Ideas' }))
    await waitFor(() => expect(editor().content).toContain('#Folio could show'))

    const file = pagesDir(tree).children.get('Ideas.md') as FakeFileHandle
    await act(async () => {
      await file.writeContent('A new thought about #Reading.\n')
    })
    fireEvent.click(screen.getByRole('button', { name: 'Reload Ideas.md from disk' }))
    await waitFor(() => expect(editor().content).toContain('A new thought about'))
    // The index re-parsed the page: its forward link is in the Links list.
    expect(links().getByRole('button', { name: 'Reading' })).toBeTruthy()
  })

  it('is offered only for an open page the folder holds', async () => {
    render(<App />)
    await openFixture(buildTree({ ...FIXTURE, boards: { 'Plan.excalidraw': '{}' } }))
    // Today's journal has no file yet: nothing to re-read.
    expect(screen.queryByRole('button', { name: /^Reload .* from disk$/ })).toBeNull()

    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    await screen.findByRole('button', { name: 'Reload Welcome.md from disk' })

    // A board is not a page.
    boardInstances.list.length = 0
    fireEvent.click(filesSection().getByRole('button', { name: 'Plan.excalidraw' }))
    await screen.findByTestId('board-view')
    expect(screen.queryByRole('button', { name: /^Reload .* from disk$/ })).toBeNull()
  })

  it('carries no control on the no-folder state', async () => {
    vi.stubGlobal('showDirectoryPicker', vi.fn())
    try {
      render(<App />)
      await screen.findByText('Open a folder to begin.')
      expect(screen.queryByRole('button', { name: /^Reload .* from disk$/ })).toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('asks before discarding unsaved edits, and cancelling keeps them', async () => {
    render(<App />)
    const tree = await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(editor().content).toContain('This is Folio'))
    editor().emitChange('mine, unsaved')
    const dirty = await screen.findByRole('status')
    expect(dirty.textContent).toBe('Unsaved changes')

    const file = pagesDir(tree).children.get('Welcome.md') as FakeFileHandle
    await act(async () => {
      await file.writeContent('written outside\n')
    })
    fireEvent.click(screen.getByRole('button', { name: 'Reload Welcome.md from disk' }))

    // The question names the page and the loss, and the page keeps its text
    // while it is open.
    const dialog = await screen.findByRole('dialog', { name: 'Reload from disk?' })
    expect(dialog.textContent).toContain('Welcome.md')
    expect(dialog.textContent).toContain('unsaved edits')
    expect(editor().content).toBe('mine, unsaved')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog', { name: 'Reload from disk?' })).toBeNull()
    expect(editor().content).toBe('mine, unsaved')
    expect(screen.getByRole('status').textContent).toBe('Unsaved changes')
    // Nothing was read into the page, and the file still holds what the outside
    // tool wrote.
    expect(await (await file.getFile()).text()).toBe('written outside\n')
  })

  it('confirming shows the file\u2019s text and never writes the discarded edits', async () => {
    const write = vi.spyOn(FileSystemVaultStorage.prototype, 'write')
    try {
      render(<App />)
      const tree = await openFixture()
      fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
      await waitFor(() => expect(editor().content).toContain('This is Folio'))
      editor().emitChange('mine, unsaved')
      await screen.findByRole('status')

      const file = pagesDir(tree).children.get('Welcome.md') as FakeFileHandle
      await act(async () => {
        await file.writeContent('written outside\n')
      })
      fireEvent.click(screen.getByRole('button', { name: 'Reload Welcome.md from disk' }))
      const dialog = await screen.findByRole('dialog', { name: 'Reload from disk?' })
      fireEvent.click(within(dialog).getByRole('button', { name: 'Reload' }))

      // The file's text is the page's, and the page reads clean.
      await waitFor(() => expect(editor().content).toBe('written outside\n\n'))
      await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
      // The discarded edits never reached the folder: the pending debounced
      // write was cancelled, so the file still holds the outside text.
      expect(await (await file.getFile()).text()).toBe('written outside\n')
      expect(vaultWrites(write)).toEqual([])
    } finally {
      write.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('reports a failed read and keeps the page\u2019s text', async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(editor().content).toContain('This is Folio'))
    const shown = editor().content

    // The file cannot be read: removed, or the folder's permission revoked.
    const read = FileSystemVaultStorage.prototype.read
    const spy = vi
      .spyOn(FileSystemVaultStorage.prototype, 'read')
      .mockImplementation(async function (this: FileSystemVaultStorage, path: string) {
        if (path === 'pages/Welcome.md') throw new DOMException('gone', 'NotFoundError')
        return read.call(this, path)
      })
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Reload Welcome.md from disk' }))
      const status = await screen.findByRole('status')
      expect(status.textContent).toBe('Reload failed')
      // The page and its draft are as they were.
      expect(editor().content).toBe(shown)

      // An edit is the next news, so the report clears with it.
      editor().emitChange('typing after the failure')
      await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Unsaved changes'))
    } finally {
      spy.mockRestore()
      vi.unstubAllGlobals()
    }
  })
})

describe('a page ends with an empty line (add-trailing-empty-line)', () => {
  it('shows the empty line on open and leaves the file untouched', async () => {
    render(<App />)
    const tree = await openFixture(buildTree({ pages: { 'NoLine.md': 'Done' } }))
    fireEvent.click(await screen.findByRole('button', { name: 'NoLine' }))
    await waitFor(() => expect(editor().setContents[0]).toBe('Done\n\n'))
    // Opening does not write: the file still ends at its last content line.
    const file = pagesDir(tree).children.get('NoLine.md') as FakeFileHandle
    expect(await (await file.getFile()).text()).toBe('Done')
    vi.unstubAllGlobals()
  })

  it('writes exactly one trailing empty line on save', async () => {
    render(<App />)
    const tree = await openFixture(buildTree({ pages: { 'NoLine.md': 'Done' } }))
    fireEvent.click(await screen.findByRole('button', { name: 'NoLine' }))
    await waitFor(() => expect(editor().setContents[0]).toBe('Done\n\n'))
    editor().emitChange('Done more')
    // Observe the dirty state first: "no status" is also true before React has
    // rendered the edit, so the wait below could pass on a clean pane and the
    // file assertion would read the pre-edit content.
    const status = await screen.findByRole('status')
    expect(status.textContent).toBe('Unsaved changes')
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull(), { timeout: 3000 })
    const file = pagesDir(tree).children.get('NoLine.md') as FakeFileHandle
    expect(await (await file.getFile()).text()).toBe('Done more\n\n')
    vi.unstubAllGlobals()
  })
})

describe('asset drag & drop (page-editing spec)', () => {
  it('copies a dropped image into assets/ and inserts its link at the cursor', async () => {
    render(<App />)
    const tree = await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))

    const dataTransfer = {
      files: [new File(['imgbytes'], 'photo.png', { type: 'image/png' })],
      items: [
        {
          kind: 'file',
          getAsFile: () => new File(['imgbytes'], 'photo.png', { type: 'image/png' }),
        },
      ],
      types: [],
      getData: () => '',
    }
    fireEvent.drop(pane(), { dataTransfer })

    await waitFor(() => expect(editor().insertions).toContain('![photo](assets/photo.png)'))
    const assetsDir = tree.children.get('assets') as FakeDirectoryHandle
    expect(assetsDir).toBeTruthy()
    const file = assetsDir.children.get('photo.png') as FakeFileHandle
    expect(await (await file.getFile()).text()).toBe('imgbytes')
    vi.unstubAllGlobals()
  })

  it('renders a vault image reference through the active folder storage', async () => {
    // render-vault-images: a page whose markdown references a vault image shows
    // the file, read out of the open vault through the app's wiring. The page is
    // today's journal, which the app opens by itself on folder open, so the test
    // needs no sidebar click and no page switch: one seed, one render pass.
    const readBinary = vi.spyOn(FileSystemVaultStorage.prototype, 'readBinary')
    const journal = localDayString(new Date())
    const tree = buildTree({
      ...FIXTURE,
      // buildTree nests by object, so the journal file goes inside the folder
      // it lives in and the asset inside assets/.
      journals: { ...FIXTURE.journals, [`${journal}.md`]: '![photo](assets/photo.png)' },
      assets: { 'photo.png': 'imgbytes' },
    })
    tree.name = 'notes'
    vi.stubGlobal(
      'showDirectoryPicker',
      vi.fn(async () => tree as unknown as FileSystemDirectoryHandle),
    )
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add folder' }))

    // The editor renders the reference as an image element and the pane points
    // it at the vault file's bytes.
    const img = await waitFor(() => {
      const el = document.querySelector('main img')
      expect(el).not.toBeNull()
      expect(el?.getAttribute('src')).toMatch(/^blob:/)
      return el as HTMLImageElement
    })
    expect(readBinary).toHaveBeenCalledWith('assets/photo.png')
    expect(img.getAttribute('alt')).toBe('photo')
    // The page's markdown is untouched: only the rendered element was re-pointed.
    expect(editor().content).toBe('![photo](assets/photo.png)\n\n')
    readBinary.mockRestore()
    vi.unstubAllGlobals()
  })

  it('pasting a bitmap attaches it and it renders from the vault', async () => {
    // attach-pasted-files: the paste gesture feeds the same intake as a drop,
    // and the result renders through the vault-image path.
    render(<App />)
    const tree = await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(editor().content).toContain('This is Folio'))

    const bitmap = new File(['png'], 'image.png', { type: 'image/png' })
    await act(async () => {
      fireEvent.paste(pane(), {
        clipboardData: {
          files: [bitmap],
          items: [{ kind: 'file', getAsFile: () => bitmap }],
          getData: () => '',
        },
      })
    })

    // The asset landed under a timestamped name and the page links it.
    const insertion = editor().insertions.at(-1) ?? ''
    const linked = /^!\[(pasted-\d{8}-\d{6})\]\(assets\/(pasted-\d{8}-\d{6}\.png)\)$/.exec(
      insertion,
    )
    expect(linked).not.toBeNull()
    const assetsDir = tree.children.get('assets') as FakeDirectoryHandle
    expect(assetsDir.children.has(linked![2])).toBe(true)

    // And the reference renders the bytes that were just pasted.
    const img = await waitFor(
      () => {
        const el = document.querySelector('main img')
        expect(el?.getAttribute('src')).toMatch(/^blob:/)
        return el as HTMLImageElement
      },
      { timeout: 4000 },
    )
    expect(img.getAttribute('alt')).toBe(linked![1])
    vi.unstubAllGlobals()
  })
})

describe('links pane navigation (static-navigation + ui-shell spec)', () => {
  const meta = () => screen.getByRole('complementary', { name: 'Page sidebar' })

  it('clicking a backlink row opens the referring page', async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Folio' }))
    // Folio's backlinks: Inbox and Ideas. Click Ideas to navigate there.
    fireEvent.click(within(meta()).getAllByRole('button', { name: 'Ideas' })[0])
    await waitFor(() =>
      expect(editor().setContents[0]).toContain('Half-formed thoughts worth keeping'),
    )
    expect(filesSection().getByRole('button', { name: 'Ideas' }).getAttribute('aria-current')).toBe(
      'page',
    )
    vi.unstubAllGlobals()
  })

  it('a dangling forwardlink opens blank and materializes on first save', async () => {
    render(<App />)
    const tree = await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Folio' }))
    // Folio references #architecture (no such file). Clicking the dimmed row
    // opens it as a blank in-memory page; no file is created yet.
    fireEvent.click(await within(meta()).findByRole('button', { name: 'architecture' }))
    expect(pagesDir(tree).children.get('architecture.md')).toBeUndefined()
    await waitFor(() => expect(editor().setContents[0]).toBe('\n'))

    // First edit reads as a brand-new page, not an edit to an existing file.
    editor().emitChange('Notes on how the shell fits together')
    const status = await screen.findByRole('status')
    expect(status.textContent).toBe('New page: created on first save')

    // The save materializes the file on disk and clears the indicator.
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull(), { timeout: 3000 })
    const file = pagesDir(tree).children.get('architecture.md') as FakeFileHandle
    expect(await (await file.getFile()).text()).toBe('Notes on how the shell fits together\n\n')
    vi.unstubAllGlobals()
  })

  it('a forwardlink to a date opens the journal day', async () => {
    render(<App />)
    const tree = await openFixture()
    const journalsDir = tree.children.get('journals') as FakeDirectoryHandle
    // The auto-opened today journal gains a date reference; wait for the save
    // so the row derives from the index.
    editor().emitChange('See #[[2026-09-19]] for that day')
    await waitFor(
      () => expect(journalsDir.children.has(`${localDayString(new Date())}.md`)).toBe(true),
      { timeout: 3000 },
    )

    // No journal file for the day: the row is dimmed, and clicking it opens
    // the journal day without writing a file.
    const row = await within(meta()).findByRole(
      'button',
      { name: '2026-09-19' },
      {
        timeout: 3000,
      },
    )
    expect(row.className).toContain('dimmed')
    fireEvent.click(row)
    await waitFor(() => expect(editor().setContents[0]).toBe('\n'))
    expect(journalsDir.children.get('2026-09-19.md')).toBeUndefined()
    expect(screen.getByTitle('journals/2026-09-19.md').textContent).toContain(
      'journals/2026-09-19.md',
    )
    vi.unstubAllGlobals()
  })
})

describe('journal calendar (static-navigation + ui-shell spec)', () => {
  it('clicking a day without a file opens blank and materializes on first save', async () => {
    render(<App />)
    const tree = await openFixture()
    const journalsDir = tree.children.get('journals') as FakeDirectoryHandle
    // Step into the fixture's month (September 2026) via a marked day.
    fireEvent.click(await screen.findByRole('button', { name: 'September 3, 2026' }))
    await waitFor(() =>
      expect(editor().setContents[0]).toContain('Sketching how backlinks should behave'),
    )

    // An unmarked day in the same month: clicking it opens a blank page and
    // creates no file (no orphan days for days merely visited).
    fireEvent.click(screen.getByRole('button', { name: 'September 18, 2026' }))
    expect(journalsDir.children.get('2026-09-18.md')).toBeUndefined()
    await waitFor(() => expect(editor().setContents[0]).toBe('\n'))

    // Writing into the day reads as a brand-new page, then materializes it.
    editor().emitChange('Wrote a journal entry')
    const status = await screen.findByRole('status')
    expect(status.textContent).toBe('New page: created on first save')
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull(), { timeout: 3000 })
    const file = journalsDir.children.get('2026-09-18.md') as FakeFileHandle
    expect(await (await file.getFile()).text()).toBe('Wrote a journal entry\n\n')

    // Once the day exists it is marked in the calendar.
    const day = screen.getByRole('button', { name: 'September 18, 2026' })
    await waitFor(() => expect(day.classList.contains(styles.marked)).toBe(true))
    vi.unstubAllGlobals()
  })
})

describe('reference completion', () => {
  it('feeds the editor from the live index, rebuilding on save only', async () => {
    render(<App />)
    await openFixture()
    // The app's pool reaches the editor through the seam.
    await waitFor(() =>
      expect(
        editor()
          .suggest('Read')
          .map((row) => row.name),
      ).toContain('Reading'),
    )

    // A keystroke and a page switch only touch drafts and routing: no rebuild.
    const afterOpen = candidateCalls.count
    editor().emitChange('Edited the today note')
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    expect(candidateCalls.count).toBe(afterOpen)

    // The debounced save lands, the index is replaced, and the pool is rebuilt.
    await waitFor(() => expect(candidateCalls.count).toBeGreaterThan(afterOpen), {
      timeout: 3000,
    })
    vi.unstubAllGlobals()
  })

  // The destination picker's pool follows the same budget (add-asset-references,
  // design D4): the vault's files, handed to the editor through the same seam,
  // rebuilt when the index changes and never per keystroke or page switch.
  it('feeds the destination picker from the vault, rebuilding on save only', async () => {
    render(<App />)
    await openFixture(buildTree({ ...FIXTURE, assets: { 'Q3 report.pdf': 'x' } }))
    await waitFor(() =>
      expect(
        editor()
          .suggestFiles('q3', false)
          .map((row) => row.path),
      ).toEqual(['assets/Q3 report.pdf']),
    )
    // An image's destination takes only images, so the PDF is not offered.
    expect(editor().suggestFiles('q3', true)).toEqual([])

    const afterOpen = fileCandidateCalls.count
    editor().emitChange('Edited the today note')
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    expect(fileCandidateCalls.count).toBe(afterOpen)

    await waitFor(() => expect(fileCandidateCalls.count).toBeGreaterThan(afterOpen), {
      timeout: 3000,
    })
    vi.unstubAllGlobals()
  })
})

describe('folder rail flow', () => {
  it('shows the Add folder button before any folder opens', async () => {
    // The control is gated on the picker: stub it for the supported case
    // (warn-unsupported-browser).
    vi.stubGlobal('showDirectoryPicker', vi.fn())
    try {
      render(<App />)
      await screen.findByRole('button', { name: 'Add folder' })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("switching folders resets to the new folder's journal; re-clicking the active folder keeps the page", async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    expect(within(pane()).queryByRole('heading', { level: 1 })).toBeNull()
    await waitFor(() => expect(editor().setContents[0]).toContain('This is Folio'))

    const home = buildTree({ pages: { 'b.md': 'b' } })
    home.name = 'Home'
    vi.stubGlobal(
      'showDirectoryPicker',
      vi.fn(async () => home as unknown as FileSystemDirectoryHandle),
    )
    // Re-clicking the active folder is not a switch: page stays.
    fireEvent.click(await screen.findByRole('button', { name: 'Open folder notes' }))
    // Re-clicking the active folder is not a switch: the same page stays.
    expect(within(pane()).queryByRole('heading', { level: 1 })).toBeNull()
    expect(editor().setContents[0]).toContain('This is Folio')

    // Adding a second folder is not a switch either.
    fireEvent.click(await screen.findByRole('button', { name: 'Add folder' }))
    await screen.findByRole('button', { name: 'b' })

    // Switching to a different folder resets the open page to the new
    // folder's today journal (journal-home) — blank here, since Home has no
    // journals directory.
    fireEvent.click(await screen.findByRole('button', { name: 'Open folder Home' }))
    await waitFor(() => expect(editor().setContents[0]).toBe('\n'))
    expect(within(pane()).queryByText('Your notes appear here.')).toBeNull()
    expect(within(pane()).queryByRole('heading', { level: 1, name: 'Welcome' })).toBeNull()
    vi.unstubAllGlobals()
  })
})
describe('content search over the real index (search spec)', () => {
  it('is disabled before a vault folder opens', () => {
    render(<App />)
    expect(
      (screen.getByRole('button', { name: 'Open search' }) as HTMLButtonElement).disabled,
    ).toBe(true)
    // The chord is inert without a vault, so the spotlight never appears.
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens a page from a search result', async () => {
    render(<App />)
    await openFixture()
    await screen.findByRole('button', { name: 'Welcome' }) // index built: search is enabled
    const search = searchInput()
    fireEvent.change(search, { target: { value: 'backlinks' } })
    // 'backlinks' matches Ideas.md (page) and journals/2026-09-03.md (journal).
    await waitFor(() => expect(searchOptions().getAllByRole('option').length).toBe(2))
    fireEvent.click(searchOptions().getByRole('option', { name: /^Ideas/ }))
    await waitFor(() =>
      expect(editor().setContents[0]).toContain('Half-formed thoughts worth keeping'),
    )
    vi.unstubAllGlobals()
  })

  it('keeps the located block framed after leaving the page and coming back', async () => {
    render(<App />)
    await openFixture()
    await screen.findByRole('button', { name: 'Welcome' })
    fireEvent.change(searchInput(), { target: { value: 'backlinks' } })
    await waitFor(() => expect(searchOptions().getAllByRole('option').length).toBe(2))
    fireEvent.click(searchOptions().getByRole('option', { name: /^Ideas/ }))
    await waitFor(() => expect(editor().highlights.length).toBeGreaterThan(0))
    const located = editor().highlights[editor().highlights.length - 1]
    expect(located).toEqual([expect.any(Number)])

    // Leave the located page: a navigation naming no block clears nothing, so
    // the page it lands on is handed no frame.
    fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(editor().content).toContain('This is Folio'))
    expect(editor().highlights[editor().highlights.length - 1]).toEqual([])

    // Come back, with no search: the frame belongs to the page, so it is there.
    fireEvent.click(filesSection().getByRole('button', { name: 'Ideas' }))
    await waitFor(() => expect(editor().highlights).toContainEqual(located))

    // And it comes back through page history too, which navigates by path and
    // names no block.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    await waitFor(() => expect(editor().content).toContain('This is Folio'))
    fireEvent.click(screen.getByRole('button', { name: 'Forward' }))
    await waitFor(() => expect(editor().highlights).toContainEqual(located))
    vi.unstubAllGlobals()
  })

  it('frames every block holding the match when a result opens', async () => {
    render(<App />)
    await openFixture(buildTree({ pages: { 'Notes.md': '# dog\n\nBody dog\n\nMore dog\n' } }))
    await screen.findByRole('button', { name: 'Notes' })
    fireEvent.change(searchInput(), { target: { value: 'dog' } })
    await waitFor(() => expect(searchOptions().getAllByRole('option').length).toBe(1))
    fireEvent.click(searchOptions().getByRole('option', { name: /^Notes/ }))
    // The search already knows every occurrence; the pane is handed each block
    // it falls in, not only the first (frame-every-matching-block).
    await waitFor(() => expect(editor().highlights.length).toBeGreaterThan(0))
    expect(editor().highlights[editor().highlights.length - 1]).toEqual([0, 1, 2])
    vi.unstubAllGlobals()
  })

  it('clears the frames on Escape', async () => {
    render(<App />)
    await openFixture(buildTree({ pages: { 'Notes.md': '# dog\n\nBody dog\n' } }))
    await screen.findByRole('button', { name: 'Notes' })
    fireEvent.change(searchInput(), { target: { value: 'dog' } })
    await waitFor(() => expect(searchOptions().getAllByRole('option').length).toBe(1))
    fireEvent.click(searchOptions().getByRole('option', { name: /^Notes/ }))
    await waitFor(() => expect(editor().highlights[editor().highlights.length - 1]).toEqual([0, 1]))

    // Escape is the lowest claim on the key, so with nothing else open it
    // dismisses the frames (dismiss-located-block-frames).
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(editor().highlights[editor().highlights.length - 1]).toEqual([]))
    vi.unstubAllGlobals()
  })

  it('leaves the frames when the spotlight claims Escape', async () => {
    render(<App />)
    await openFixture(buildTree({ pages: { 'Notes.md': '# dog\n\nBody dog\n' } }))
    await screen.findByRole('button', { name: 'Notes' })
    fireEvent.change(searchInput(), { target: { value: 'dog' } })
    await waitFor(() => expect(searchOptions().getAllByRole('option').length).toBe(1))
    fireEvent.click(searchOptions().getByRole('option', { name: /^Notes/ }))
    await waitFor(() => expect(editor().highlights[editor().highlights.length - 1]).toEqual([0, 1]))

    // Reopen the spotlight (the query is kept) and Escape it: it clears and
    // closes, and the frames survive because the surface owns the key.
    const input = searchInput()
    fireEvent.keyDown(input, { key: 'Escape' })
    await waitFor(() => expect((input.closest('dialog') as HTMLDialogElement).open).toBe(false))
    expect(editor().highlights[editor().highlights.length - 1]).toEqual([0, 1])
    vi.unstubAllGlobals()
  })

  it('leaves the frames when the results view claims Escape', async () => {
    render(<App />)
    await openFixture(buildTree({ pages: { 'Notes.md': '# dog\n\nBody dog\n' } }))
    await screen.findByRole('button', { name: 'Notes' })
    fireEvent.change(searchInput(), { target: { value: 'dog' } })
    await waitFor(() => expect(searchOptions().getAllByRole('option').length).toBe(1))
    fireEvent.click(searchOptions().getByRole('option', { name: /^Notes/ }))
    await waitFor(() => expect(editor().highlights[editor().highlights.length - 1]).toEqual([0, 1]))

    // See-all opens the full results view; Escape there closes the view. The
    // frames are left alone, so returning to the page shows them again.
    searchInput()
    fireEvent.click(await screen.findByRole('button', { name: /See all/ }))
    const view = await screen.findByRole('main', { name: 'Search results' })
    fireEvent.keyDown(view, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('main', { name: 'Search results' })).toBeNull())
    await waitFor(() => expect(editor().highlights[editor().highlights.length - 1]).toEqual([0, 1]))
    vi.unstubAllGlobals()
  })

  it('keeps a cleared page unmarked until the next locate', async () => {
    render(<App />)
    await openFixture(
      buildTree({ pages: { 'Notes.md': '# dog\n\nBody dog\n', 'Other.md': 'Nothing here.\n' } }),
    )
    await screen.findByRole('button', { name: 'Notes' })
    fireEvent.change(searchInput(), { target: { value: 'dog' } })
    await waitFor(() => expect(searchOptions().getAllByRole('option').length).toBe(1))
    fireEvent.click(searchOptions().getByRole('option', { name: /^Notes/ }))
    await waitFor(() => expect(editor().highlights[editor().highlights.length - 1]).toEqual([0, 1]))

    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(editor().highlights[editor().highlights.length - 1]).toEqual([]))

    // The slot is empty, so leaving the page and coming back finds it unmarked.
    fireEvent.click(filesSection().getByRole('button', { name: 'Other' }))
    await waitFor(() => expect(editor().content).toContain('Nothing here'))
    fireEvent.click(filesSection().getByRole('button', { name: 'Notes' }))
    await waitFor(() => expect(editor().content).toContain('Body dog'))
    expect(editor().highlights[editor().highlights.length - 1]).toEqual([])

    // A later locate frames it again.
    fireEvent.change(searchInput(), { target: { value: 'dog' } })
    await waitFor(() => expect(searchOptions().getAllByRole('option').length).toBe(1))
    fireEvent.click(searchOptions().getByRole('option', { name: /^Notes/ }))
    await waitFor(() => expect(editor().highlights[editor().highlights.length - 1]).toEqual([0, 1]))
    vi.unstubAllGlobals()
  })

  it('opens a journal day from a search result like the calendar would', async () => {
    render(<App />)
    await openFixture()
    await screen.findByRole('button', { name: 'Welcome' }) // index built: search is enabled
    const search = searchInput()
    fireEvent.change(search, { target: { value: 'fresh vault' } })
    // Only journals/2026-09-02.md holds the phrase; the result is labelled
    // with the pretty date and opens the day through the shared selection path.
    const day = await screen.findByRole('option', { name: /September 2, 2026/ })
    fireEvent.click(day)
    await waitFor(() => expect(editor().setContents[0]).toContain('Started a fresh vault'))
    vi.unstubAllGlobals()
  })

  it('switching folders clears the query and closes the dropdown', async () => {
    render(<App />)
    await openFixture()
    await screen.findByRole('button', { name: 'Welcome' }) // index built: search is enabled
    const search = searchInput()
    fireEvent.change(search, { target: { value: 'backlinks' } })
    await waitFor(() => expect(searchOptions().getAllByRole('option').length).toBeGreaterThan(0))

    const home = buildTree({ pages: { 'b.md': 'b' } })
    home.name = 'Home'
    vi.stubGlobal(
      'showDirectoryPicker',
      vi.fn(async () => home as unknown as FileSystemDirectoryHandle),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Add folder' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Open folder Home' }))
    // The folder switch closes the spotlight; its folder-keyed remount clears
    // the query (search: scoped to the active vault). Reopening shows the
    // operator list, since the query is empty, not a stale result set.
    expect(screen.queryByRole('dialog')).toBeNull()
    const reopened = searchInput()
    expect(reopened.value).toBe('')
    expect(screen.queryByRole('listbox', { name: 'Search results' })).toBeNull()
    vi.unstubAllGlobals()
  })
})

describe('search results view (search-results-view spec)', () => {
  const search = () => searchInput()
  const seeAll = () => screen.getByRole('button', { name: 'See all 4 results' })
  // The fixture: 'folio' matches Welcome, Inbox, Ideas, Folio (4 pages, no
  // journal day); 'backlinks' matches Ideas + journals/2026-09-03.md.

  it('opens the full results view from the see-all row', async () => {
    render(<App />)
    await openFixture()
    await screen.findByRole('button', { name: 'Welcome' }) // index built: search enabled
    fireEvent.change(search(), { target: { value: 'folio' } })
    await waitFor(() => expect(seeAll()).toBeTruthy())
    fireEvent.click(seeAll())
    // The main pane hosts the results view: query summary, count, no pager.
    expect(within(pane()).getByText('4 matches')).toBeTruthy()
    expect(within(pane()).getByRole('button', { name: /^Welcome/ })).toBeTruthy()
    expect(within(pane()).getByRole('button', { name: /^Inbox/ })).toBeTruthy()
    expect(within(pane()).getByRole('button', { name: /^Folio/ })).toBeTruthy()
    expect(within(pane()).queryByRole('button', { name: /Next/ })).toBeNull()
    vi.unstubAllGlobals()
  })

  it('opens a result from the results view into the editor', async () => {
    render(<App />)
    await openFixture()
    await screen.findByRole('button', { name: 'Welcome' })
    fireEvent.change(search(), { target: { value: 'folio' } })
    await waitFor(() => expect(seeAll()).toBeTruthy())
    fireEvent.click(seeAll())
    fireEvent.click(within(pane()).getByRole('button', { name: /^Inbox/ }))
    await waitFor(() => expect(editor().setContents[0]).toContain('A place to drop thoughts'))
    // The results view is gone; only the editor content remains.
    expect(within(pane()).queryByText('4 matches')).toBeNull()
    vi.unstubAllGlobals()
  })

  it('the meta panel is empty while the results view is open', async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    fireEvent.change(search(), { target: { value: 'folio' } })
    await waitFor(() => expect(seeAll()).toBeTruthy())
    fireEvent.click(seeAll())
    // Page metadata is page-scoped: empty placeholders while browsing.
    screen.getByText('Links appear once a page is open.')
    vi.unstubAllGlobals()
  })

  it('returns to results via the dropdown after opening a result', async () => {
    render(<App />)
    await openFixture()
    await screen.findByRole('button', { name: 'Welcome' })
    fireEvent.change(search(), { target: { value: 'folio' } })
    await waitFor(() => expect(seeAll()).toBeTruthy())
    fireEvent.click(seeAll())
    fireEvent.click(within(pane()).getByRole('button', { name: /^Folio/ }))
    await waitFor(() => expect(editor().setContents[0]).toContain('Notes on building Folio itself'))
    // Reopening the spotlight (query kept) restores the dropdown, and its
    // see-all row returns to the results view.
    fireEvent.focus(search())
    const row = await screen.findByRole('button', { name: 'See all 4 results' })
    fireEvent.click(row)
    expect(within(pane()).getByText('4 matches')).toBeTruthy()
    vi.unstubAllGlobals()
  })

  it('editing the query while the results view is open re-runs it', async () => {
    render(<App />)
    await openFixture()
    await screen.findByRole('button', { name: 'Welcome' })
    fireEvent.change(search(), { target: { value: 'folio' } })
    await waitFor(() => expect(seeAll()).toBeTruthy())
    fireEvent.click(seeAll())
    fireEvent.change(search(), { target: { value: 'backlinks' } })
    // Ideas (page) and journals/2026-09-03.md (journal) both re-run live.
    await waitFor(() => expect(within(pane()).getByText('2 matches')).toBeTruthy())
    expect(within(pane()).getByRole('button', { name: /September 3, 2026/ })).toBeTruthy()
    vi.unstubAllGlobals()
  })

  it('a query with no matches closes the results view', async () => {
    render(<App />)
    await openFixture()
    await screen.findByRole('button', { name: 'Welcome' })
    fireEvent.change(search(), { target: { value: 'folio' } })
    await waitFor(() => expect(seeAll()).toBeTruthy())
    fireEvent.click(seeAll())
    const previous = editor()
    fireEvent.change(search(), { target: { value: 'xyzzy' } })
    // No matches: the results view closes and the previously open page — the
    // auto-opened blank today journal (journal-home) — shows again; the
    // dropdown shows its empty state for the query.
    await waitFor(() => expect(editor()).not.toBe(previous))
    expect(editor().setContents[0]).toBe('\n')
    expect(within(pane()).queryByText('Your notes appear here.')).toBeNull()
    screen.getByText('No matches for \u201Cxyzzy\u201D.')
    vi.unstubAllGlobals()
  })

  it('browsing the results view writes nothing to the vault', async () => {
    render(<App />)
    const tree = await openFixture()
    await screen.findByRole('button', { name: 'Welcome' })
    fireEvent.change(search(), { target: { value: 'folio' } })
    await waitFor(() => expect(seeAll()).toBeTruthy())
    fireEvent.click(seeAll())
    const before = [...pagesDir(tree).children.keys()].sort()
    const previous = editor()
    fireEvent.keyDown(pane(), { key: 'Escape' })
    // Escape closes back to the previously open page (the blank today
    // journal), and browsing alone writes nothing to the vault.
    await waitFor(() => expect(editor()).not.toBe(previous))
    expect(editor().setContents[0]).toBe('\n')
    expect([...pagesDir(tree).children.keys()].sort()).toEqual(before)
    vi.unstubAllGlobals()
  })
})

describe('pinned pages (add-pinned-pages)', () => {
  // The five fixture page rows in the Pages section, in DOM order (scoped to
  // the sidebar; the rail's brand is outside this region).
  const pageRowTitles = () =>
    within(screen.getByRole('complementary', { name: 'Notes' }))
      .getAllByRole('button')
      .map((b) => (b.textContent ?? '').trim())
      .filter((t) => ['Welcome', 'Inbox', 'Ideas', 'Folio', 'Reading'].includes(t))

  it('favorites a page from its row menu, persists, and unfavorites', async () => {
    render(<App />)
    const tree = await openFixture()
    const storage = new FileSystemVaultStorage(tree as unknown as FileSystemDirectoryHandle)
    await screen.findByRole('button', { name: 'Welcome' })

    // Favorite a page that is not even open, straight from its row's menu.
    fireEvent.contextMenu(filesSection().getByRole('button', { name: 'Welcome' }), {
      clientX: 40,
      clientY: 40,
    })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Favorite' }))

    // The row gains the favorite style and leads the list; no extra control is
    // added to the row itself.
    await waitFor(() => expect(pageRowTitles()[0]).toBe('Welcome'))
    const welcomeRow = filesSection().getByRole('button', { name: 'Welcome' })
    expect(welcomeRow.getAttribute('data-pinned')).toBe('true')
    expect(welcomeRow.querySelector('svg')).toBeNull()
    // It persists in the vault meta file, not the app.
    expect(await storage.read('.folio/pins.md')).toContain('- pages/Welcome.md')

    // The menu now reads Unfavorite; activating it restores edit order and
    // clears the marker.
    fireEvent.contextMenu(filesSection().getByRole('button', { name: 'Welcome' }), {
      clientX: 40,
      clientY: 40,
    })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Unfavorite' }))
    await waitFor(() =>
      expect(pageRowTitles()).toEqual(['Reading', 'Folio', 'Ideas', 'Inbox', 'Welcome']),
    )
    const welcomeRow2 = filesSection().getByRole('button', { name: 'Welcome' })
    expect(welcomeRow2.getAttribute('data-pinned')).toBeNull()
    vi.unstubAllGlobals()
  })
})

describe('reference badges (add-reference-badges)', () => {
  it('clicking a reference badge opens its target page', async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(editor().setContents[0]).toContain('#Inbox'))

    // Welcome references #Inbox, an existing page: activating the badge
    // resolves the name and opens Inbox.
    editor().emitReferenceClick('Inbox')
    await waitFor(() => expect(editor().setContents[0]).toContain('A place to drop thoughts'))
    expect(screen.getByRole('button', { name: 'Inbox' }).getAttribute('aria-current')).toBe('page')
    vi.unstubAllGlobals()
  })

  it('clicking a reference to a missing page opens a blank page', async () => {
    render(<App />)
    const tree = await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(editor().setContents[0]).toContain('#notes'))

    // #notes has no file: the badge opens a blank page and creates nothing
    // until the first save (the Forwardlinks rule).
    editor().emitReferenceClick('notes')
    await waitFor(() => expect(editor().setContents[0]).toBe('\n'))
    expect(pagesDir(tree).children.get('notes.md')).toBeUndefined()
    vi.unstubAllGlobals()
  })

  it('clicking a reference to a date opens the journal day, not a page', async () => {
    render(<App />)
    const tree = await openFixture()
    const journalsDir = tree.children.get('journals') as FakeDirectoryHandle
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(editor().setContents[0]).toContain('This is Folio'))

    // 2026-09-19 has no journal file: the badge opens the day, the breadcrumb
    // names the journal path, and nothing is written under pages/ or journals/.
    editor().emitReferenceClick('2026-09-19')
    await waitFor(() => expect(editor().setContents[0]).toBe('\n'))
    expect(screen.getByTitle('journals/2026-09-19.md').textContent).toContain(
      'journals/2026-09-19.md',
    )
    expect(journalsDir.children.get('2026-09-19.md')).toBeUndefined()
    expect(pagesDir(tree).children.get('2026-09-19.md')).toBeUndefined()
    // The calendar anchors to the day that opened.
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'September 19, 2026' }).getAttribute('aria-current'),
      ).toBe('date'),
    )
    vi.unstubAllGlobals()
  })

  it('a self-reference does not navigate', async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(editor().setContents[0]).toContain('This is Folio'))

    const before = editor().setContents.length
    editor().emitReferenceClick('Welcome')
    // Still on Welcome: no remount, no new editor instance.
    expect(screen.getByRole('button', { name: 'Welcome' }).getAttribute('aria-current')).toBe(
      'page',
    )
    expect(editor().setContents).toHaveLength(before)
    vi.unstubAllGlobals()
  })
})

// Applying a key combination from the reference (apply-shortcuts-on-click):
// the shell routes an editor row to the editor and an app row to the document,
// disables rows whose surface is unavailable, and keeps the one non-keydown row
// a plain label.
describe('applying shortcuts from the reference (apply-shortcuts-on-click)', () => {
  const openReference = async () => {
    const summary = await screen.findByText('Keyboard shortcuts')
    const section = summary.closest('details') as HTMLDetailsElement
    if (!section.open) fireEvent.click(summary)
    return section
  }
  const control = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement

  it('disables every row while no surface can accept it', async () => {
    render(<App />)
    await openReference()
    // No vault: no editor is mounted and search is disabled, so no row acts.
    for (const name of [
      'Undo Ctrl+Z',
      'Open reference Ctrl+Enter',
      'Back Ctrl+[',
      'Forward Ctrl+]',
      'Search notes Ctrl+K',
    ]) {
      expect(control(name).disabled).toBe(true)
    }
    // The formatting rows are gone, so nothing offers a chord the editor cannot
    // claim (swap-editor-to-codemirror-live-preview).
    expect(screen.queryByRole('button', { name: /^Bold/ })).toBeNull()
  })

  it('enables the editor rows once a page is open and sends the chord to the editor', async () => {
    render(<App />)
    await openFixture()
    await openReference()
    expect(control('Undo Ctrl+Z').disabled).toBe(false)
    expect(control('Search notes Ctrl+K').disabled).toBe(false)
    fireEvent.click(control('Undo Ctrl+Z'))
    expect(editor().chords).toEqual(['Mod-z'])
    vi.unstubAllGlobals()
  })

  it('routes the app row through the document, focusing the search box', async () => {
    render(<App />)
    await openFixture()
    await openReference()
    fireEvent.click(control('Search notes Ctrl+K'))
    // The chord reaches the app's own document listener, which opens the
    // spotlight and focuses its input.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Search notes')))
    vi.unstubAllGlobals()
  })

  // add-compact-the-history-shortcut-row: the history chords share one row, and
  // each control disables on its own direction; activating one steps the trail
  // through the same document dispatch the search row uses.
  it('steps the trail from the shared history row and gates each direction on its own', async () => {
    render(<App />)
    await openFixture()
    await openReference()
    const todayPath = `journals/${localDayString(new Date())}.md`

    // One row, labelled for the pair, carries both controls.
    const row = screen.getByText('Back / Forward').closest('li') as HTMLElement
    expect(within(row).getByRole('button', { name: 'Back Ctrl+[' })).toBeTruthy()
    expect(within(row).getByRole('button', { name: 'Forward Ctrl+]' })).toBeTruthy()

    // The journal is the trail's only entry, so Back has nowhere to step.
    expect(control('Back Ctrl+[').disabled).toBe(true)
    expect(control('Forward Ctrl+]').disabled).toBe(true)

    fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(control('Back Ctrl+[').disabled).toBe(false))
    expect(control('Forward Ctrl+]').disabled).toBe(true)

    fireEvent.click(control('Back Ctrl+['))
    await waitFor(() => screen.getByTitle(todayPath))
    expect(control('Forward Ctrl+]').disabled).toBe(false)
    vi.unstubAllGlobals()
  })

  it('does not re-render the reference on an ordinary edit', async () => {
    render(<App />)
    await openFixture()
    await openReference()
    expect(displayKeyCalls.count).toBeGreaterThan(0)
    const before = displayKeyCalls.count

    // A keystroke reaches App as a draft change; the reference's props are
    // unchanged, so memo bails out and displayKeys is not called again.
    await act(async () => {
      editor().emitChange('a different body')
    })
    expect(editor().content).toBe('a different body')
    expect(displayKeyCalls.count).toBe(before)

    vi.unstubAllGlobals()
  })
})

describe('history navigation (add-history-navigation spec)', () => {
  // Back and Forward live in the sidebar's navigation row now
  // (move-nav-controls-to-the-sidebar), so they are queried globally rather
  // than through the Files listing.
  const back = () => screen.getByRole('button', { name: 'Back' }) as HTMLButtonElement
  const forward = () => screen.getByRole('button', { name: 'Forward' }) as HTMLButtonElement
  // The page the sidebar marks as open.
  const openRow = () =>
    filesSection()
      .getAllByRole('button')
      .find((b) => b.getAttribute('aria-current') === 'page')?.textContent

  it('offers nowhere to step at the start of a session', async () => {
    render(<App />)
    await openFixture()
    // The journal the app opened by itself is the trail's only entry.
    expect(back().disabled).toBe(true)
    expect(forward().disabled).toBe(true)
    vi.unstubAllGlobals()
  })

  it('steps back and forward through the pages opened, without adding entries', async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))
    fireEvent.click(filesSection().getByRole('button', { name: 'Reading' }))
    await waitFor(() => expect(openRow()).toBe('Reading'))
    expect(back().disabled).toBe(false)
    expect(forward().disabled).toBe(true)

    fireEvent.click(back())
    await waitFor(() => expect(openRow()).toBe('Welcome'))
    expect(forward().disabled).toBe(false)

    fireEvent.click(forward())
    await waitFor(() => expect(openRow()).toBe('Reading'))

    // The step added no entry: stepping back again reaches Welcome (an
    // appended entry would have made Back land on Reading itself).
    fireEvent.click(back())
    await waitFor(() => expect(openRow()).toBe('Welcome'))
    expect(forward().disabled).toBe(false)
    vi.unstubAllGlobals()
  })

  // add-history-keyboard-shortcuts: the Logseq chords, Mod+[ and Mod+] (Ctrl
  // here), step the same trail the sidebar's controls do.
  it('steps back and forward with the history chords, without adding entries', async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))
    fireEvent.click(filesSection().getByRole('button', { name: 'Reading' }))
    await waitFor(() => expect(openRow()).toBe('Reading'))

    fireEvent.keyDown(document, { key: '[', ctrlKey: true })
    await waitFor(() => expect(openRow()).toBe('Welcome'))
    expect(forward().disabled).toBe(false)

    fireEvent.keyDown(document, { key: ']', ctrlKey: true })
    await waitFor(() => expect(openRow()).toBe('Reading'))

    // The keyboard step added no entry: Back reaches Welcome again.
    fireEvent.keyDown(document, { key: '[', ctrlKey: true })
    await waitFor(() => expect(openRow()).toBe('Welcome'))
    vi.unstubAllGlobals()
  })

  it('does nothing at the trail ends, and leaves the chord to the browser with no vault', async () => {
    render(<App />)
    await openFixture()
    const todayPath = `journals/${localDayString(new Date())}.md`
    fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))
    await waitFor(() => screen.getByTitle('pages/Welcome.md'))
    fireEvent.keyDown(document, { key: '[', ctrlKey: true })
    await waitFor(() => screen.getByTitle(todayPath))

    // The trail is back at its start, so the chord leaves the open page alone.
    fireEvent.keyDown(document, { key: '[', ctrlKey: true })
    screen.getByTitle(todayPath)
    vi.unstubAllGlobals()
  })

  it('does not claim the history chords on the landing screen', () => {
    render(<App />)
    const event = new KeyboardEvent('keydown', {
      key: '[',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    })
    document.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })

  it('discards what was ahead when a new page opens', async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))
    fireEvent.click(filesSection().getByRole('button', { name: 'Reading' }))
    fireEvent.click(filesSection().getByRole('button', { name: 'Folio' }))
    fireEvent.click(back()) // back to Reading
    await waitFor(() => expect(openRow()).toBe('Reading'))
    expect(forward().disabled).toBe(false)

    // A fresh navigation from a backed-out position starts a new line.
    fireEvent.click(filesSection().getByRole('button', { name: 'Inbox' }))
    await waitFor(() => expect(openRow()).toBe('Inbox'))
    expect(forward().disabled).toBe(true)
    fireEvent.click(back())
    await waitFor(() => expect(openRow()).toBe('Reading'))
    fireEvent.click(forward())
    await waitFor(() => expect(openRow()).toBe('Inbox'))
    vi.unstubAllGlobals()
  })

  it('clears the trail when the folder changes', async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))
    fireEvent.click(filesSection().getByRole('button', { name: 'Reading' }))
    await waitFor(() => expect(back().disabled).toBe(false))

    const home = buildTree({ pages: { 'b.md': 'b' } })
    home.name = 'Home'
    vi.stubGlobal(
      'showDirectoryPicker',
      vi.fn(async () => home as unknown as FileSystemDirectoryHandle),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Add folder' }))
    await screen.findByRole('button', { name: 'b' })
    fireEvent.click(await screen.findByRole('button', { name: 'Open folder Home' }))
    await waitFor(() => expect(editor().setContents[0]).toBe('\n'))

    // The new folder's own today journal is the trail, and nothing from the
    // previous vault can be reached any more.
    expect(back().disabled).toBe(true)
    expect(forward().disabled).toBe(true)
    vi.unstubAllGlobals()
  })

  it('records navigation without writing anything to the vault', async () => {
    render(<App />)
    const tree = await openFixture()
    const meta = () => screen.getByRole('complementary', { name: 'Page sidebar' })
    const before = [...pagesDir(tree).children.keys()].sort()
    const write = vi.spyOn(FileSystemVaultStorage.prototype, 'write')

    fireEvent.click(await screen.findByRole('button', { name: 'Folio' }))
    // Folio references #architecture, which has no file: opening it creates a
    // blank page, and mere recording must not materialize it.
    fireEvent.click(within(meta()).getByRole('button', { name: 'architecture' }))
    await waitFor(() => expect(editor().setContents[0]).toBe('\n'))
    await waitFor(() => expect(back().disabled).toBe(false))

    expect(vaultWrites(write)).toEqual([])
    expect([...pagesDir(tree).children.keys()].sort()).toEqual(before)
    write.mockRestore()
    vi.unstubAllGlobals()
  })

  it('does not re-render the sidebar on a keystroke, but does on a navigation', async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(editor().setContents[0]).toContain('This is Folio'))

    const before = dayLabelCalls.count
    // The keystroke re-renders App (the save indicator appears) while the
    // sidebar's props are unchanged, so the memoized sidebar does not run.
    await act(async () => {
      editor().emitChange('a keystroke')
    })
    screen.getByRole('status')
    expect(dayLabelCalls.count).toBe(before)

    // A navigation does change what the sidebar shows, so it re-renders.
    fireEvent.click(filesSection().getByRole('button', { name: 'Reading' }))
    expect(dayLabelCalls.count).toBeGreaterThan(before)
    vi.unstubAllGlobals()
  })

  it('keeps the row context menu off the typing path', async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(editor().setContents[0]).toContain('This is Folio'))

    // Open and dismiss the row menu: its state changes only on those gestures.
    fireEvent.contextMenu(filesSection().getByRole('button', { name: 'Welcome' }), {
      clientX: 40,
      clientY: 40,
    })
    screen.getByRole('menu')
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()

    // Typing re-renders App (the save indicator) but creates no menu and does
    // not re-render the memoized sidebar.
    const before = dayLabelCalls.count
    await act(async () => {
      editor().emitChange('a keystroke')
    })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(dayLabelCalls.count).toBe(before)
    vi.unstubAllGlobals()
  })

  it("Today opens the current day's journal and records it", async () => {
    render(<App />)
    const tree = await openFixture()
    const today = new Date()
    const todayPath = `journals/${localDayString(today)}.md`
    // Leave today's journal for a page, so the control has to bring it back.
    fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))
    await waitFor(() => screen.getByTitle('pages/Welcome.md'))

    fireEvent.click(screen.getByRole('button', { name: 'Today' }))
    await waitFor(() => screen.getByTitle(todayPath))
    // The open day is marked in the calendar, and the open was recorded like
    // any other navigation: Back lands on the page it displaced.
    expect(screen.getByRole('button', { name: dayLabel(today) }).getAttribute('aria-current')).toBe(
      'date',
    )
    fireEvent.click(back())
    await waitFor(() => expect(openRow()).toBe('Welcome'))

    // The fixture has no file for today, and merely opening created none.
    const journalsDir = tree.children.get('journals') as FakeDirectoryHandle
    expect(journalsDir.children.size).toBe(3)
    vi.unstubAllGlobals()
  })
})

// restore-the-place-you-left: the trail says which page a step returns to, and
// the pane now says where in it the reader was. A fresh open still starts at
// the top; only a step restores.
describe('the place you left a page at (restore-the-place-you-left)', () => {
  const back = () => screen.getByRole('button', { name: 'Back' }) as HTMLButtonElement
  const forward = () => screen.getByRole('button', { name: 'Forward' }) as HTMLButtonElement
  const pane = () => screen.getByRole('main') as HTMLElement
  // jsdom has no layout, so an offset is whatever the pane is given and a
  // `scroll` event is what a reader moving the page emits.
  const scrollTo = (top: number) => {
    const el = pane()
    el.scrollTop = top
    fireEvent.scroll(el)
  }

  it('steps back to where you were in the page, not just to the page', async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(editor().setContents[0]).toContain('This is Folio'))
    scrollTo(400)

    // Opening another page is a fresh navigation: it starts at the top.
    fireEvent.click(filesSection().getByRole('button', { name: 'Reading' }))
    await waitFor(() => expect(editor().setContents[0]).toContain('A running list'))
    expect(pane().scrollTop).toBe(0)
    scrollTo(120)

    // Back returns the page *and* the place it was left at.
    fireEvent.click(back())
    await waitFor(() => expect(editor().setContents[0]).toContain('This is Folio'))
    await waitFor(() => expect(pane().scrollTop).toBe(400))

    // Forward does the same for what Back left behind.
    fireEvent.click(forward())
    await waitFor(() => expect(editor().setContents[0]).toContain('A running list'))
    await waitFor(() => expect(pane().scrollTop).toBe(120))

    // A step opening a closed page starts at the top: nothing is remembered
    // for it, and the step's place did not leak into a later open.
    fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(editor().setContents[0]).toContain('This is Folio'))
    expect(pane().scrollTop).toBe(0)
    vi.unstubAllGlobals()
  })

  it('forgets the places when the folder changes', async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(editor().setContents[0]).toContain('This is Folio'))
    scrollTo(400)

    const home = buildTree({ pages: { 'b.md': 'b' } })
    home.name = 'Home'
    vi.stubGlobal(
      'showDirectoryPicker',
      vi.fn(async () => home as unknown as FileSystemDirectoryHandle),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Add folder' }))
    await screen.findByRole('button', { name: 'b' })
    fireEvent.click(await screen.findByRole('button', { name: 'Open folder Home' }))
    await waitFor(() => expect(editor().setContents[0]).toBe('\n'))

    // The places belonged to the previous folder's pages and went with its
    // trail, so there is nothing to step back to and nothing to restore.
    expect(back().disabled).toBe(true)
    expect(pane().scrollTop).toBe(0)
    vi.unstubAllGlobals()
  })
})

// search-assets-by-name: a vault file is findable by name from the one surface
// that is already the app's "find the thing" gesture, and selecting it opens the
// file rather than navigating (ADR-0021).
describe('search over the vault assets (search-assets-by-name)', () => {
  const search = () => searchInput()

  it('finds a file by name and opens it without navigating', async () => {
    const tree = buildTree({
      pages: { 'Report.md': 'no references here' },
      journals: { '2026-09-02.md': 'start' },
      assets: { 'q3-report.pdf': 'pdf bytes' },
    })
    const tab = { opener: null, location: { href: '' }, close: vi.fn() }
    const opened = vi.fn(() => tab)
    vi.stubGlobal('open', opened)

    render(<App />)
    await openFixture(tree)
    fireEvent.click(await screen.findByRole('button', { name: 'Report' }))

    fireEvent.change(search(), { target: { value: 'q3-report' } })
    const row = await screen.findByRole('option', { name: /q3-report\.pdf/ })
    const dropdown = screen.getByRole('listbox', { name: 'Search results' })
    expect(within(dropdown).getByText('Assets')).toBeTruthy()

    fireEvent.click(row)
    await waitFor(() => expect(opened).toHaveBeenCalledTimes(1))
    expect(tab.location.href).toMatch(/^blob:/)
    // Opening a file is not navigation: the same page is still open behind it.
    expect(editor().setContents[0]).toContain('no references here')
    vi.unstubAllGlobals()
  })

  it('does not match the contents of a file', async () => {
    const tree = buildTree({
      pages: { 'Report.md': 'plain body' },
      journals: { '2026-09-02.md': 'start' },
      assets: { 'report.pdf': 'confidential revenue figures' },
    })
    render(<App />)
    await openFixture(tree)
    fireEvent.change(search(), { target: { value: 'confidential' } })
    await waitFor(() => screen.getByText(/No matches for/))
    vi.unstubAllGlobals()
  })

  it('selects a file from the full results view and keeps the view', async () => {
    const tree = buildTree({
      pages: { 'Report.md': 'plain body' },
      journals: { '2026-09-02.md': 'start' },
      assets: { 'q3-report.pdf': 'pdf bytes' },
    })
    const tab = { opener: null, location: { href: '' }, close: vi.fn() }
    const opened = vi.fn(() => tab)
    vi.stubGlobal('open', opened)

    render(<App />)
    await openFixture(tree)
    fireEvent.change(search(), { target: { value: 'q3-report' } })
    fireEvent.click(await screen.findByRole('button', { name: /See all/ }))

    const view = await screen.findByRole('main', { name: 'Search results' })
    fireEvent.click(within(view).getByRole('button', { name: /q3-report\.pdf/ }))
    await waitFor(() => expect(opened).toHaveBeenCalledTimes(1))
    // The view is still there: nothing navigated, so there is no page to return to.
    screen.getByRole('main', { name: 'Search results' })
    vi.unstubAllGlobals()
  })
})

describe('whiteboards (add-whiteboards)', () => {
  it('opens a board from a board-reference badge and returns via Back', async () => {
    boardInstances.list.length = 0
    render(<App />)
    const tree = buildTree({
      pages: { 'Ideas.md': 'A sketch: #!Migration' },
      boards: { 'Migration.excalidraw': '{"type":"excalidraw","elements":[]}' },
    })
    await openFixture(tree)
    fireEvent.click(filesSection().getByRole('button', { name: 'Ideas' }))
    await waitFor(() => expect(editor().content).toContain('#!Migration'))

    act(() => editor().emitReferenceClick('Migration', 'board'))
    const board = await screen.findByTestId('board-view')
    // The board's file text reached the host, and the editor pane is gone.
    expect(board.getAttribute('data-scene')).toContain('"type":"excalidraw"')
    expect(screen.queryByRole('main')).toBeNull()

    // Back returns to the page that referenced it (the trail recorded the board).
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    await waitFor(() => screen.getByRole('main'))
  })

  it('keeps the scene of the board still open when an earlier read lands late', async () => {
    boardInstances.list.length = 0
    render(<App />)
    const tree = buildTree({
      pages: { 'Ideas.md': 'nothing' },
      boards: { 'X.excalidraw': '{"scene":"X"}', 'Y.excalidraw': '{"scene":"Y"}' },
    })
    await openFixture(tree)

    // Hold both board reads open, so the order they land in is the test's.
    const pending = new Map<string, (text: string) => void>()
    const storageRead = FileSystemVaultStorage.prototype.read
    const spy = vi
      .spyOn(FileSystemVaultStorage.prototype, 'read')
      .mockImplementation(async function (this: FileSystemVaultStorage, path: string) {
        if (!path.startsWith('boards/')) return storageRead.call(this, path)
        return new Promise<string>((resolve) => pending.set(path, resolve))
      })
    try {
      fireEvent.click(filesSection().getByRole('button', { name: 'X.excalidraw' }))
      fireEvent.click(filesSection().getByRole('button', { name: 'Y.excalidraw' }))

      // X's read lands while Y is open: it must not mount Y's board with X's scene.
      await act(async () => pending.get('boards/X.excalidraw')?.('{"scene":"X"}'))
      expect(boardInstances.list).toEqual([])

      await act(async () => pending.get('boards/Y.excalidraw')?.('{"scene":"Y"}'))
      expect(boardInstances.list.map((board) => board.scene)).toEqual(['{"scene":"Y"}'])
    } finally {
      spy.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('lists a board in the sidebar and opens it', async () => {
    boardInstances.list.length = 0
    render(<App />)
    const tree = buildTree({
      pages: { 'Ideas.md': 'nothing' },
      boards: { 'Migration.excalidraw': '{}' },
    })
    await openFixture(tree)
    fireEvent.click(filesSection().getByRole('button', { name: 'Migration.excalidraw' }))
    await screen.findByTestId('board-view')
  })

  it('passes the open board its canonical reference token for the blank note', async () => {
    boardInstances.list.length = 0
    render(<App />)
    const tree = buildTree({
      pages: { 'Ideas.md': 'A sketch: #![[Migration topology]]' },
      boards: { 'Migration.excalidraw': '{}' },
    })
    await openFixture(tree)
    fireEvent.click(filesSection().getByRole('button', { name: 'Ideas' }))
    await waitFor(() => expect(editor().content).toContain('#![[Migration topology]]'))

    // A reference to a board with no file opens a blank board (the page rule).
    act(() => editor().emitReferenceClick('Migration topology', 'board'))
    await screen.findByTestId('board-view')
    // The host is handed the token the note prints: the board's filename stem
    // in the canonical form for a spaced name, which is bracketed.
    expect(boardInstances.list.at(-1)?.token).toBe('#![[Migration topology]]')
    // Opening a board with no file creates none.
    const boardsDir = tree.children.get('boards') as FakeDirectoryHandle
    expect(boardsDir.children.get('Migration topology.excalidraw')).toBeUndefined()
    vi.unstubAllGlobals()
  })

  it('names an existing board by its stem token', async () => {
    boardInstances.list.length = 0
    render(<App />)
    const tree = buildTree({
      pages: { 'Ideas.md': 'nothing' },
      boards: { 'sprint-14.excalidraw': '{}' },
    })
    await openFixture(tree)
    fireEvent.click(filesSection().getByRole('button', { name: 'sprint-14.excalidraw' }))
    await screen.findByTestId('board-view')
    expect(boardInstances.list.at(-1)?.token).toBe('#!sprint-14')
  })

  it('shows the pages that reference the open board', async () => {
    boardInstances.list.length = 0
    render(<App />)
    const tree = buildTree({
      pages: { 'Ideas.md': 'A sketch: #!Migration' },
      boards: { 'Migration.excalidraw': '{}' },
    })
    await openFixture(tree)
    fireEvent.click(filesSection().getByRole('button', { name: 'Migration.excalidraw' }))
    await screen.findByTestId('board-view')
    const panel = within(screen.getByRole('complementary', { name: 'Page sidebar' }))
    expect(panel.getByText('Referenced by')).toBeTruthy()
    await waitFor(() => expect(panel.getByRole('button', { name: 'Ideas' })).toBeTruthy())
  })

  it("orders a board's Referenced by rows by last-edited", async () => {
    boardInstances.list.length = 0
    const tree = buildTree({
      pages: { 'First.md': 'See #!Migration.', 'Second.md': 'Also #!Migration.' },
      boards: { 'Migration.excalidraw': '{}' },
    })
    const pages = pagesDir(tree)
    ;(pages.children.get('First.md') as FakeFileHandle).lastModified = 100
    ;(pages.children.get('Second.md') as FakeFileHandle).lastModified = 200
    render(<App />)
    await openFixture(tree)
    fireEvent.click(filesSection().getByRole('button', { name: 'Migration.excalidraw' }))
    await screen.findByTestId('board-view')
    await waitFor(() =>
      expect(section('Referenced by').getByRole('button', { name: 'Second' })).toBeTruthy(),
    )
    const labels = section('Referenced by')
      .getAllByRole('button')
      .map((b) => b.textContent)
    expect(labels).toEqual(['inSecond', 'inFirst'])
    vi.unstubAllGlobals()
  })
})

describe('board references in the meta panel (board-references-in-panel)', () => {
  it("lists a page's board reference in References and opens the board", async () => {
    boardInstances.list.length = 0
    render(<App />)
    const tree = buildTree({
      pages: { 'Ideas.md': 'A sketch: #!Migration' },
      boards: { 'Migration.excalidraw': '{}' },
    })
    await openFixture(tree)
    fireEvent.click(filesSection().getByRole('button', { name: 'Ideas' }))

    const row = await links().findByRole('button', {
      name: 'Migration.excalidraw',
    })
    expect(row.className).not.toContain('dimmed')

    fireEvent.click(row)
    await screen.findByTestId('board-view')
  })

  it('lists one row when a token and a path link name one board', async () => {
    boardInstances.list.length = 0
    render(<App />)
    const tree = buildTree({
      pages: { 'Ideas.md': '#!Migration and [x](boards/Migration.excalidraw)' },
      boards: { 'Migration.excalidraw': '{}' },
    })
    await openFixture(tree)
    fireEvent.click(filesSection().getByRole('button', { name: 'Ideas' }))
    const rows = await links().findAllByRole('button', {
      name: 'Migration.excalidraw',
    })
    expect(rows).toHaveLength(1)
  })

  it('dims a board reference the vault does not hold', async () => {
    boardInstances.list.length = 0
    render(<App />)
    const tree = buildTree({ pages: { 'Ideas.md': 'A sketch: #!Architecture' } })
    await openFixture(tree)
    fireEvent.click(filesSection().getByRole('button', { name: 'Ideas' }))
    const row = await links().findByRole('button', {
      name: 'Architecture.excalidraw',
    })
    expect(row.className).toContain('dimmed')
  })
})

describe('collapsible sidebars (add-collapsible-sidebars spec)', () => {
  it('renders a full-height strip for each side, both expanded', () => {
    render(<App />)
    const left = screen.getByRole('button', { name: 'Collapse left navigation' })
    expect(left.getAttribute('aria-expanded')).toBe('true')
    expect(left.getAttribute('aria-controls')).toBe('folder-rail sidebar-pane')
    const right = screen.getByRole('button', { name: 'Collapse meta panel' })
    expect(right.getAttribute('aria-expanded')).toBe('true')
    expect(right.getAttribute('aria-controls')).toBe('meta-panel')
  })

  it('folds the rail and the sidebar away and back without touching the editor', () => {
    render(<App />)
    const pane = document.getElementById('sidebar-pane') as HTMLElement
    const rail = document.getElementById('folder-rail') as HTMLElement
    expect(pane.className).not.toContain(sidebarStyles.collapsed)
    expect(rail.className).not.toContain(railStyles.collapsed)

    fireEvent.click(screen.getByRole('button', { name: 'Collapse left navigation' }))
    // Both keep their nodes (so accordion state survives) and take the
    // collapsed class; the strip flips its name and state.
    expect(document.getElementById('sidebar-pane')).toBe(pane)
    expect(document.getElementById('folder-rail')).toBe(rail)
    expect(pane.className).toContain(sidebarStyles.collapsed)
    expect(rail.className).toContain(railStyles.collapsed)
    const expanded = screen.getByRole('button', { name: 'Expand left navigation' })
    expect(expanded.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(expanded)
    expect(pane.className).not.toContain(sidebarStyles.collapsed)
    expect(rail.className).not.toContain(railStyles.collapsed)
    screen.getByRole('button', { name: 'Open search' })
    expect(
      screen
        .getByRole('button', { name: 'Collapse left navigation' })
        .getAttribute('aria-expanded'),
    ).toBe('true')
  })

  it('keeps a collapsed pane mounted so its sections survive the round trip', () => {
    render(<App />)
    const summary = screen.getByText('Keyboard shortcuts')
    const details = summary.closest('details') as HTMLDetailsElement
    expect(details.open).toBe(false)
    fireEvent.click(summary)
    expect(details.open).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Collapse meta panel' }))
    expect((document.getElementById('meta-panel') as HTMLElement).className).toContain(
      metaStyles.collapsed,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Expand meta panel' }))

    const reopened = screen.getByText('Keyboard shortcuts').closest('details') as HTMLDetailsElement
    expect(reopened).toBe(details)
    expect(reopened.open).toBe(true)
  })
})

// Revealing the open page in the Files listing (reveal-open-page-in-files, the
// status-bar reveal requirement): the status bar's page name is the trigger and
// the sidebar does the work. The reveal is a view operation, so it re-renders
// nothing and writes nothing.
describe('revealing the open page in the Files listing (reveal-open-page-in-files)', () => {
  const scrollIntoView = vi.fn()

  // jsdom ships no scrollIntoView, so the test defines the seam the browser
  // provides; focus works in both.
  beforeEach(() => {
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      value: scrollIntoView,
      configurable: true,
      writable: true,
    })
  })
  afterEach(() => {
    scrollIntoView.mockClear()
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  })

  const revealButton = (name: string) =>
    screen.getByRole('button', { name: `Reveal ${name} in Files` })

  it("reveals the open page's row from the status bar", async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))
    await waitFor(() => screen.getByTitle('pages/Welcome.md'))

    fireEvent.click(revealButton('Welcome.md'))

    const row = filesSection().getByRole('button', { name: 'Welcome' })
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
    expect(document.activeElement).toBe(row)
    // View-only: the page stays open, and the path group's controls are the
    // page's name, the reload press beside it (reload-the-open-page-from-disk),
    // and the copy-path control (copy-page-path) - never the directory crumb,
    // which stays inert text.
    const crumb = screen.getByTitle('pages/Welcome.md')
    expect(crumb.querySelectorAll('button')).toHaveLength(3)
    expect(revealButton('Welcome.md')).toBeTruthy()
    expect(within(crumb).getByRole('button', { name: 'Copy path pages/Welcome.md' })).toBeTruthy()
    expect(crumb.querySelector(`.${statusBarStyles.crumbDirs}`)?.querySelector('button')).toBeNull()
    vi.unstubAllGlobals()
  })

  it('unfolds a folded left navigation before revealing', async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))
    await waitFor(() => screen.getByTitle('pages/Welcome.md'))

    fireEvent.click(screen.getByRole('button', { name: 'Collapse left navigation' }))
    const pane = document.getElementById('sidebar-pane') as HTMLElement
    expect(pane.className).toContain(sidebarStyles.collapsed)

    fireEvent.click(revealButton('Welcome.md'))

    // The pane unfolds first, then the row takes focus.
    await waitFor(() => expect(pane.className).not.toContain(sidebarStyles.collapsed))
    await waitFor(() =>
      expect(document.activeElement).toBe(filesSection().getByRole('button', { name: 'Welcome' })),
    )
    vi.unstubAllGlobals()
  })

  it('opens a collapsed Files section before revealing', async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))
    await waitFor(() => screen.getByTitle('pages/Welcome.md'))

    const files = (screen.getByText('Files') as HTMLElement).closest(
      'details',
    ) as HTMLDetailsElement
    files.open = false

    fireEvent.click(revealButton('Welcome.md'))

    expect(files.open).toBe(true)
    expect(document.activeElement).toBe(filesSection().getByRole('button', { name: 'Welcome' }))
    vi.unstubAllGlobals()
  })

  it("leaves a board's breadcrumb inert", async () => {
    boardInstances.list.length = 0
    render(<App />)
    const tree = buildTree({
      pages: { 'Ideas.md': 'nothing' },
      boards: { 'Migration.excalidraw': '{}' },
    })
    await openFixture(tree)
    fireEvent.click(filesSection().getByRole('button', { name: 'Migration.excalidraw' }))
    await screen.findByTestId('board-view')
    // A board has a Files row but its name is not a control; the path group
    // still offers the copy-path control beside it (copy-page-path).
    const crumb = screen.getByTitle('boards/Migration.excalidraw')
    expect(within(crumb).queryByRole('button', { name: /Reveal|Show/ })).toBeNull()
    expect(
      within(crumb).getByRole('button', { name: 'Copy path boards/Migration.excalidraw' }),
    ).toBeTruthy()
    vi.unstubAllGlobals()
  })

  it('changes nothing but what it reveals', async () => {
    render(<App />)
    const tree = await openFixture()
    fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(editor().setContents[0]).toContain('This is Folio'))
    const pagesBefore = (tree.children.get('pages') as FakeDirectoryHandle).children.size

    fireEvent.click(revealButton('Welcome.md'))

    // Same page open, same editor seeding, no file materialized.
    screen.getByTitle('pages/Welcome.md')
    expect(editor().setContents[0]).toContain('This is Folio')
    expect((tree.children.get('pages') as FakeDirectoryHandle).children.size).toBe(pagesBefore)
    vi.unstubAllGlobals()
  })

  it('creates a page with no file so it can be revealed', async () => {
    render(<App />)
    const tree = await openFixture()
    fireEvent.click(filesSection().getByRole('button', { name: 'Folio' }))
    await waitFor(() => expect(editor().setContents[0]).toContain('#architecture'))
    // Folio references #architecture, which has no file: the badge opens a blank
    // page, and the crumb is still a control (reveal-a-page-that-has-no-file).
    editor().emitReferenceClick('architecture')
    await waitFor(() => expect(editor().setContents[0]).toBe('\n'))
    expect(pagesDir(tree).children.get('architecture.md')).toBeUndefined()

    fireEvent.click(revealButton('architecture.md'))

    // The reveal writes the page the way its first save would, then the row it
    // creates takes focus.
    await waitFor(() => expect(pagesDir(tree).children.has('architecture.md')).toBe(true))
    const file = pagesDir(tree).children.get('architecture.md') as FakeFileHandle
    expect(await (await file.getFile()).text()).toBe('\n')
    const row = await waitFor(() => filesSection().getByRole('button', { name: 'architecture' }))
    expect(document.activeElement).toBe(row)
    expect(editor().setContents[0]).toBe('\n')
    vi.unstubAllGlobals()
  })

  it('writes the open text of a page with no file when revealing it', async () => {
    render(<App />)
    const tree = await openFixture()
    fireEvent.click(filesSection().getByRole('button', { name: 'Folio' }))
    await waitFor(() => expect(editor().setContents[0]).toContain('#architecture'))
    editor().emitReferenceClick('architecture')
    await waitFor(() => expect(editor().setContents[0]).toBe('\n'))

    // The page has unsaved text and still no file; the reveal must not lose it.
    editor().emitChange('Notes on how the shell fits together')
    fireEvent.click(revealButton('architecture.md'))

    await waitFor(
      async () => {
        const file = pagesDir(tree).children.get('architecture.md') as FakeFileHandle
        expect(await (await file.getFile()).text()).toBe('Notes on how the shell fits together\n\n')
      },
      { timeout: 3000 },
    )
    vi.unstubAllGlobals()
  })

  it('keeps the reveal off the typing path', async () => {
    render(<App />)
    await openFixture()
    fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(editor().setContents[0]).toContain('This is Folio'))

    // The reveal click re-renders nothing, so the memoized sidebar keeps its
    // prop identities (dayLabel runs once per rendered calendar cell).
    const before = dayLabelCalls.count
    fireEvent.click(revealButton('Welcome.md'))
    expect(dayLabelCalls.count).toBe(before)
    expect(scrollIntoView).toHaveBeenCalledTimes(1)

    // A keystroke re-renders App (the save indicator) but reveals nothing and
    // leaves focus where the reveal put it.
    await act(async () => {
      editor().emitChange('a keystroke')
    })
    screen.getByRole('status')
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    expect(dayLabelCalls.count).toBe(before)
    expect(document.activeElement).toBe(filesSection().getByRole('button', { name: 'Welcome' }))
    vi.unstubAllGlobals()
  })
})

// Locating the open journal day in its calendar
// (focus-the-journal-day-in-the-calendar): the status bar's day crumb is the
// trigger and the sidebar's calendar does the work — it moves to the day's
// month and puts focus on the day's cell, opening nothing and writing nothing.
describe('locating the open journal day in the calendar (focus-the-journal-day-in-the-calendar)', () => {
  const scrollIntoView = vi.fn()

  // jsdom ships no scrollIntoView, so the test defines the seam the browser
  // provides; focus works in both.
  beforeEach(() => {
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      value: scrollIntoView,
      configurable: true,
      writable: true,
    })
  })
  afterEach(() => {
    scrollIntoView.mockClear()
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    vi.unstubAllGlobals()
  })

  const todayDate = () => localDayString(new Date())
  const todayPath = () => `journals/${todayDate()}.md`
  const todayCell = () => screen.getByRole('button', { name: dayLabel(new Date()) })
  const dayCrumb = () =>
    screen.getByRole('button', { name: `Show ${todayDate()}.md in the Journal calendar` })

  it("locates the open day's cell from the status bar", async () => {
    render(<App />)
    await openFixture()
    await waitFor(() => screen.getByTitle(todayPath()))

    // Browse the calendar away from the open day's month: the cell is not even
    // rendered any more.
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(screen.queryByRole('button', { name: dayLabel(new Date()) })).toBeNull()

    fireEvent.click(dayCrumb())

    // Back on the day's month, scrolled to, and holding the focus.
    const now = new Date()
    screen.getByText(monthYearLabel(now.getFullYear(), now.getMonth()))
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
    expect(document.activeElement).toBe(todayCell())
  })

  it('unfolds a folded left navigation before locating the day', async () => {
    render(<App />)
    await openFixture()
    await waitFor(() => screen.getByTitle(todayPath()))

    fireEvent.click(screen.getByRole('button', { name: 'Collapse left navigation' }))
    const pane = document.getElementById('sidebar-pane') as HTMLElement
    expect(pane.className).toContain(sidebarStyles.collapsed)

    fireEvent.click(dayCrumb())

    await waitFor(() => expect(pane.className).not.toContain(sidebarStyles.collapsed))
    await waitFor(() => expect(document.activeElement).toBe(todayCell()))
  })

  it('changes nothing but where the calendar looks', async () => {
    render(<App />)
    const tree = await openFixture()
    await waitFor(() => screen.getByTitle(todayPath()))
    await act(async () => {
      editor().emitChange('half a thought')
    })
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }))

    fireEvent.click(dayCrumb())

    // The same day is open, its unsaved text is intact, and locating it wrote
    // nothing: the day had no file and still has none.
    screen.getByTitle(todayPath())
    expect(editor().content).toBe('half a thought')
    const journals = tree.children.get('journals') as FakeDirectoryHandle
    expect(journals.children.has(`${todayDate()}.md`)).toBe(false)
  })
})

describe('presenting (enable-presenting)', () => {
  it('presents the open page from its row menu and writes nothing', async () => {
    const write = vi.spyOn(FileSystemVaultStorage.prototype, 'write')
    try {
      render(<App />)
      await openFixture()
      fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))
      await waitFor(() => expect(editor().content).toContain('lightweight way'))

      editor().blocks = [
        { type: 'heading', html: '<h1>Welcome slide</h1>' },
        { type: 'hr', html: '<hr>' },
        { type: 'paragraph', html: '<p>Second slide</p>' },
      ]
      fireEvent.contextMenu(filesSection().getByRole('button', { name: 'Welcome' }), {
        clientX: 40,
        clientY: 40,
      })
      fireEvent.click(screen.getByRole('menuitem', { name: 'Present' }))

      const dialog = await screen.findByRole('dialog', { name: 'Presentation' })
      expect(within(dialog).getByRole('heading', { name: 'Welcome slide' })).toBeTruthy()
      expect(within(dialog).getByText('1 / 2')).toBeTruthy()
      fireEvent.click(within(dialog).getByRole('button', { name: 'Next slide' }))
      within(dialog).getByText('Second slide')

      fireEvent.click(within(dialog).getByRole('button', { name: 'Close presentation' }))
      expect(screen.queryByRole('dialog', { name: 'Presentation' })).toBeNull()
      expect(editor().content).toContain('lightweight way')
      expect(vaultWrites(write)).toEqual([])
    } finally {
      write.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('opens a page that is not open before presenting it', async () => {
    render(<App />)
    await openFixture()
    fireEvent.contextMenu(filesSection().getByRole('button', { name: 'Inbox' }), {
      clientX: 40,
      clientY: 40,
    })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Present' }))

    await waitFor(() => expect(screen.getByTitle('pages/Inbox.md')).toBeTruthy())
    const dialog = await screen.findByRole('dialog', { name: 'Presentation' })
    within(dialog).getByText('1 / 1')
    vi.unstubAllGlobals()
  })
})

// The Contents section (add-page-contents): the open page's headings, and a row
// that locates its heading without changing anything.
describe('page contents (add-page-contents)', () => {
  it("lists the open page's headings and locates one without changing the page", async () => {
    const write = vi.spyOn(FileSystemVaultStorage.prototype, 'write')
    try {
      render(<App />)
      const tree = buildTree({ pages: { 'Notes.md': '# Alpha\n\nBody text\n\n## Beta\n' } })
      await openFixture(tree)
      fireEvent.click(filesSection().getByRole('button', { name: 'Notes' }))
      await waitFor(() => expect(editor().content).toContain('Alpha'))

      const contents = section('Contents')
      expect(contents.getByRole('button', { name: 'Alpha' })).toBeTruthy()
      // `## Beta` is the third top-level block (heading, paragraph, heading).
      fireEvent.click(contents.getByRole('button', { name: 'Beta' }))
      await waitFor(() => expect(editor().highlights).toContainEqual([2]))

      // Locating is view-only: the page is the same and nothing is written.
      expect(editor().content).toContain('Alpha')
      expect(vaultWrites(write)).toEqual([])
    } finally {
      write.mockRestore()
      vi.unstubAllGlobals()
    }
  })
})

// The app tour (add-app-tour spec): the rail's control, the overlay's steps, the
// region hooks it resolves, and the search chord's interaction. jsdom has no
// layout, so the cut-out's real geometry is held in tests/e2e/workspace.spec.ts.
describe('the app tour (add-app-tour, tour-lives-in-the-demo)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const tourControl = () =>
    within(document.getElementById('folder-rail')!).getByRole('button', { name: 'Take the tour' })

  /** The tour exists only inside the guided demo, so opening it starts there. */
  const openDemo = async () => {
    render(<App />)
    await screen.findByRole('button', { name: 'Open the guided demo' })
    editorInstances.list.length = 0
    fireEvent.click(screen.getByRole('button', { name: 'Open the guided demo' }))
    await waitFor(() => expect(editor().content).toContain('Welcome to the Folio demo'))
  }

  it('opens from the rail control and walks the shell regions', async () => {
    vi.stubGlobal('showDirectoryPicker', vi.fn())
    await openDemo()

    // Every region a step points at renders in the demo, so the whole tour can
    // be walked from it.
    for (const selector of [
      '#folder-rail',
      '#sidebar-pane',
      '[data-tour="editor"]',
      '#meta-panel',
      '[data-tour="status"]',
    ]) {
      expect(document.querySelector(selector)).toBeTruthy()
    }

    tourControl().focus()
    fireEvent.click(tourControl())
    const card = screen.getByRole('dialog', { name: 'App tour' })
    expect(card.textContent).toContain('Your folders')
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(card.textContent).toContain('Journal and Files')
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    expect(screen.queryByRole('dialog', { name: 'App tour' })).toBeNull()
    expect(document.activeElement).toBe(tourControl())
  })

  it('offers the tour only while the demo is the active folder', async () => {
    vi.stubGlobal('showDirectoryPicker', vi.fn())
    await openDemo()

    // The demo's rail carries the tour; the feedback anchor is not in the slot.
    const rail = () => within(document.getElementById('folder-rail')!)
    rail().getByRole('button', { name: 'Take the tour' })
    expect(rail().queryByRole('link', { name: 'Send feedback on GitHub' })).toBeNull()

    // A real folder takes the slot back: no tour control, feedback instead.
    await openFixture()
    expect(rail().queryByRole('button', { name: 'Take the tour' })).toBeNull()
    rail().getByRole('link', { name: 'Send feedback on GitHub' })
  })

  it('is closed by the search chord so the overlays do not stack', async () => {
    await openDemo()
    fireEvent.click(tourControl())
    screen.getByRole('dialog', { name: 'App tour' })

    searchInput()
    expect(screen.queryByRole('dialog', { name: 'App tour' })).toBeNull()
    screen.getByLabelText('Search notes')
  })

  it('drops the editor hook while the results view owns the main slot', async () => {
    render(<App />)
    await openFixture()
    await screen.findByRole('button', { name: 'Welcome' })
    expect(document.querySelector('[data-tour="editor"]')).toBeTruthy()

    fireEvent.change(searchInput(), { target: { value: 'folio' } })
    const seeAll = await screen.findByRole('button', { name: 'See all 4 results' })
    fireEvent.click(seeAll)
    expect(document.querySelector('[data-tour="editor"]')).toBeNull()
    // The other regions stay: only the main slot changed occupant.
    expect(document.querySelector('[data-tour="status"]')).toBeTruthy()
    expect(document.getElementById('meta-panel')).toBeTruthy()
  })
})

// The compact shell (add-compact-mobile-shell spec): one view at a time, chosen
// from the status bar's app-bar controls or the open item's crumb, with the
// Android Back step closing the view instead of leaving the app. jsdom applies
// no stylesheets and has no layout, so what these tests hold is the state that
// drives the composition — the shell's view class, the controls' pressed state,
// and the history entries. The layout those classes select is checked in a
// browser.
describe('the compact shell (add-compact-mobile-shell spec)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  /** Answer the shell's breakpoint as a phone would. The listener is a no-op:
   *  a test that crosses the breakpoint re-renders, which is what the real
   *  `change` event does. */
  function stubCompact(matches = true): void {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: matches && query === COMPACT_QUERY,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    )
  }

  const shell = () => document.querySelector('.app-shell') as HTMLElement
  const shownView = () =>
    (['nav', 'editor', 'meta'] as const).find((v) => shell().classList.contains(`view-${v}`))
  const navLayer = () => document.querySelector('.layer-nav') as HTMLElement
  /** A control that closes a view pops a history entry, which jsdom dispatches
   *  asynchronously; stub the step so a test can assert it was asked for. */
  const stubBack = () => vi.spyOn(window.history, 'back').mockImplementation(() => {})

  it('settles on the brand screen when no folder is open', async () => {
    stubCompact()
    // A browser with the folder picker, which is what the phone has: without
    // it the brand screen shows the browser requirement instead of the
    // invitation, and that state has its own test.
    vi.stubGlobal('showDirectoryPicker', vi.fn())
    render(<App />)
    // 'restoring' leads with the editor, because a stored vault is about to open
    // a page. With nothing stored, the restore settles with no folder — and the
    // brand screen leads, where the folder action, the demo, and the browser
    // requirement live (make-the-app-usable-on-a-phone).
    await waitFor(() => expect(shownView()).toBe('editor'))
    screen.getByText(/Folio is a local-first notes app/)
    screen.getByText('Open a folder to begin.')
  })

  it('offers the folder picker from the brand screen on a phone', async () => {
    stubCompact()
    // The picker closes without a choice: the test is that the action asks for
    // one, not what happens to the folder afterwards.
    const picker = vi.fn(async () => {
      throw new Error('cancelled')
    })
    vi.stubGlobal('showDirectoryPicker', picker)
    render(<App />)
    await waitFor(() => expect(shownView()).toBe('editor'))
    // The rail's add control lives on the navigation view, which a phone shows
    // one at a time, so the brand screen carries the action itself.
    const open = await screen.findByRole('button', { name: 'Open folder' })
    // And the demo stays offered beside it, one step quieter.
    expect(screen.getByRole('button', { name: 'Open the guided demo' })).toBeTruthy()
    fireEvent.click(open)
    await waitFor(() => expect(picker).toHaveBeenCalled())
  })

  it('leads with the editor view once a page is open', async () => {
    stubCompact()
    render(<App />)
    await openFixture()
    await waitFor(() => expect(shownView()).toBe('editor'))
  })

  it('keeps Back, Forward, and Today in the navigation view, not the app bar', async () => {
    stubCompact()
    render(<App />)
    await openFixture()
    await waitFor(() => expect(shownView()).toBe('editor'))
    // The bar carries the two view controls alone; the session controls ride the
    // Journal row, inside the navigation view
    // (put-nav-controls-on-the-journal-header).
    const bar = document.querySelector('footer') as HTMLElement
    for (const name of ['Back', 'Forward', 'Today']) {
      expect(within(bar).queryByRole('button', { name })).toBeNull()
    }
    const sidebar = within(navLayer())
    for (const name of ['Back', 'Forward', 'Today']) {
      expect(sidebar.getByRole('button', { name })).toBeTruthy()
    }
  })

  it('locates the open journal day by showing the navigation view', async () => {
    stubCompact()
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      value: vi.fn(),
      configurable: true,
      writable: true,
    })
    try {
      render(<App />)
      await openFixture()
      await waitFor(() => expect(shownView()).toBe('editor'))
      const date = localDayString(new Date())

      // The app bar's title is the day's locator on a phone
      // (make-the-phone-read-like-an-app): the navigation view appears, then the
      // cell takes focus.
      const title = screen.getByRole('button', { name: `Show ${date} in the Journal calendar` })
      expect(title.textContent).toBe(date)
      fireEvent.click(title)

      await waitFor(() => expect(shownView()).toBe('nav'))
      await waitFor(() =>
        expect(document.activeElement).toBe(
          screen.getByRole('button', { name: dayLabel(new Date()) }),
        ),
      )
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    }
  })

  it('selects a view from the navigation bar, and the shown one does nothing', async () => {
    stubCompact()
    const back = stubBack()
    try {
      render(<App />)
      await openFixture()
      expect(shownView()).toBe('editor')

      fireEvent.click(screen.getByRole('button', { name: 'Notes' }))
      expect(shownView()).toBe('nav')
      expect(screen.getByRole('button', { name: 'Notes' }).getAttribute('aria-current')).toBe(
        'page',
      )

      fireEvent.click(screen.getByRole('button', { name: 'Details' }))
      expect(shownView()).toBe('meta')
      fireEvent.click(screen.getByRole('button', { name: 'Details' }))
      expect(shownView()).toBe('meta')

      fireEvent.click(screen.getByRole('button', { name: 'Page' }))
      expect(shownView()).toBe('editor')
      expect(screen.getByRole('button', { name: 'Page' }).getAttribute('aria-current')).toBe('page')
    } finally {
      back.mockRestore()
    }
  })

  it('opens a view with a history entry, and closing it pops that entry', async () => {
    stubCompact()
    const back = stubBack()
    try {
      render(<App />)
      await openFixture()
      const push = vi.spyOn(window.history, 'pushState')
      try {
        fireEvent.click(screen.getByRole('button', { name: 'Notes' }))
        expect(push).toHaveBeenCalledTimes(1)
        fireEvent.click(screen.getByRole('button', { name: 'Page' }))
        expect(back).toHaveBeenCalledTimes(1)
        // Selecting the editor pushes nothing: the entry it opened with is the
        // one it pops.
        expect(push).toHaveBeenCalledTimes(1)
      } finally {
        push.mockRestore()
      }
    } finally {
      back.mockRestore()
    }
  })

  it('a landing view has no entry to pop and does not step back', async () => {
    stubCompact()
    const back = stubBack()
    try {
      render(<App />)
      // With no folder the brand screen leads without having been chosen: there
      // is no shelf entry behind it, so neither a Back step nor a view control
      // takes the browser out of the app.
      await waitFor(() => expect(shownView()).toBe('editor'))
      act(() => {
        window.dispatchEvent(new Event('popstate'))
      })
      expect(shownView()).toBe('editor')
      expect(back).not.toHaveBeenCalled()
    } finally {
      back.mockRestore()
    }
  })

  it('closes the shown view on the browser back step', async () => {
    stubCompact()
    render(<App />)
    await openFixture()
    fireEvent.click(screen.getByRole('button', { name: 'Notes' }))
    expect(shownView()).toBe('nav')

    act(() => {
      window.dispatchEvent(new Event('popstate'))
    })
    expect(shownView()).toBe('editor')
  })

  it('shows the editor after a row is selected from a view', async () => {
    stubCompact()
    render(<App />)
    await openFixture()
    fireEvent.click(screen.getByRole('button', { name: 'Notes' }))
    expect(shownView()).toBe('nav')

    fireEvent.click(within(navLayer()).getByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(shownView()).toBe('editor'))
    expect(editor().content).toContain('lightweight way')
  })

  it('shows the editor when the open page is the row selected', async () => {
    stubCompact()
    render(<App />)
    await openFixture()
    // Open Welcome, come back to the list, and select the row of the page that
    // is already open: a row is a navigation, so the list must give way even
    // though the open item does not change.
    fireEvent.click(screen.getByRole('button', { name: 'Notes' }))
    fireEvent.click(within(navLayer()).getByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(shownView()).toBe('editor'))

    fireEvent.click(screen.getByRole('button', { name: 'Notes' }))
    expect(shownView()).toBe('nav')
    fireEvent.click(within(navLayer()).getByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(shownView()).toBe('editor'))
  })

  it('names the open page in the app bar and offers its actions', async () => {
    stubCompact()
    render(<App />)
    await openFixture()
    fireEvent.click(screen.getByRole('button', { name: 'Notes' }))
    fireEvent.click(within(navLayer()).getByRole('button', { name: 'Welcome' }))
    await waitFor(() => expect(shownView()).toBe('editor'))

    // The bar names the page, and its title locates the row.
    const title = screen.getByRole('button', { name: 'Reveal Welcome in Files' })
    expect(title.textContent).toBe('Welcome')
    // The page row's actions are the bar's trailing control.
    fireEvent.click(screen.getByRole('button', { name: 'Page actions' }))
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Favorite',
      'Present',
    ])
  })

  it('offers no page actions for a journal day', async () => {
    stubCompact()
    render(<App />)
    await openFixture()
    await waitFor(() => expect(shownView()).toBe('editor'))
    expect(screen.queryByRole('button', { name: 'Page actions' })).toBeNull()
  })

  it('names the navigation view folder in the app bar', async () => {
    stubCompact()
    render(<App />)
    await openFixture()
    fireEvent.click(screen.getByRole('button', { name: 'Notes' }))
    await waitFor(() => expect(shownView()).toBe('nav'))
    // The fixture folder's name is the navigation view's title.
    const bar = document.querySelector('.workspace header') as HTMLElement
    expect(bar.textContent).toBe('notes')
  })

  it('takes focus back into the editor when a chosen view closes', async () => {
    stubCompact()
    const back = stubBack()
    try {
      render(<App />)
      await openFixture()
      const before = editor().focuses
      fireEvent.click(screen.getByRole('button', { name: 'Notes' }))
      fireEvent.click(screen.getByRole('button', { name: 'Page' }))
      expect(editor().focuses).toBe(before + 1)
    } finally {
      back.mockRestore()
    }
  })

  it('shows no tour control on a narrow window', async () => {
    stubCompact()
    render(<App />)
    await waitFor(() => expect(shownView()).toBe('editor'))
    expect(screen.queryByRole('button', { name: 'Take the tour' })).toBeNull()
    // The introduction still shows; only the tour reference goes, because the
    // tour does not exist on the compact shell (tour-lives-in-the-demo).
    screen.getByText(/Folio is a local-first notes app/)
    expect(screen.queryByText(/the tour starts from/)).toBeNull()
  })

  it('leaves the wide composition alone', async () => {
    // No `matchMedia`: jsdom's absence is the wide composition, which is what
    // every other test in this file renders.
    render(<App />)
    await openFixture()
    expect(shownView()).toBeUndefined()
    for (const name of ['Notes', 'Page', 'Details']) {
      expect(screen.queryByRole('button', { name })).toBeNull()
    }
    // Both collapse strips are still there, and both panes are expanded.
    expect(document.querySelectorAll('[aria-controls="folder-rail sidebar-pane"]')).toHaveLength(1)
    expect(document.querySelectorAll('[aria-controls="meta-panel"]')).toHaveLength(1)
  })

  it('ignores a fold left over from a wider window', async () => {
    stubCompact()
    render(<App />)
    await openFixture()
    // Nothing renders a strip on compact, so a fold can only arrive from a
    // wider window; the panes must not carry it into the one-view shell.
    const sidebar = document.getElementById('sidebar-pane') as HTMLElement
    const rail = document.querySelector('.layer-nav > :first-child') as HTMLElement
    expect(sidebar.className).not.toContain(sidebarStyles.collapsed)
    expect(rail.className).not.toContain(railStyles.collapsed)
    expect(shell().className).not.toContain('left-collapsed')
  })
})

describe('reminders from the calendar (add-reminders)', () => {
  const storageOf = (tree: FakeDirectoryHandle) =>
    new FileSystemVaultStorage(tree as unknown as FileSystemDirectoryHandle)
  const dayCell = (date: Date) => screen.getByRole('button', { name: dayLabel(date) })

  it('sets a reminder for the open page from a calendar day menu', async () => {
    render(<App />)
    const tree = await openFixture()
    const store = storageOf(tree)
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    await waitFor(() => screen.getByTitle('pages/Welcome.md'))

    fireEvent.contextMenu(dayCell(new Date(2026, 8, 20)))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Every year' }))

    await waitFor(async () => {
      expect(await store.read('.folio/reminders.md')).toContain('- yearly 2026-09-20 #[[Welcome]]')
    })
    // Setting a reminder writes no page or note.
    await expect(store.read('journals/2026-09-20.md')).rejects.toThrow()
    vi.unstubAllGlobals()
  })

  it('offers no day menu while a journal day is open', async () => {
    render(<App />)
    await openFixture()
    // The app opens today's journal; a day is not a reminder target.
    fireEvent.contextMenu(dayCell(new Date(2026, 8, 20)))
    expect(screen.queryByRole('menu')).toBeNull()
    vi.unstubAllGlobals()
  })

  it('offers the day menu on a past day with only Once unavailable', async () => {
    render(<App />)
    const tree = await openFixture()
    const store = storageOf(tree)
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    await waitFor(() => screen.getByTitle('pages/Welcome.md'))

    // Today is frozen at 2026-09-15; the 14th is past.
    fireEvent.contextMenu(dayCell(new Date(2026, 8, 14)))
    screen.getByRole('menu')
    const once = screen.getByRole('menuitem', { name: 'Once, on this day' }) as HTMLButtonElement
    expect(once.disabled).toBe(true)

    // A recurrence still anchors on that day and writes its rule there.
    fireEvent.click(screen.getByRole('menuitem', { name: 'Every month' }))
    await waitFor(async () => {
      expect(await store.read('.folio/reminders.md')).toContain('- monthly 2026-09-14 #[[Welcome]]')
    })
    vi.unstubAllGlobals()
  })

  it('materializes a due reminder on open, once', async () => {
    const tree = buildTree({
      pages: { 'Welcome.md': 'hi' },
      '.folio': { 'reminders.md': '- daily 2026-09-15 #[[Take pills]]\n' },
    })
    render(<App />)
    await openFixture(tree)
    const store = storageOf(tree)
    const today = 'journals/2026-09-15.md'

    await waitFor(
      async () => {
        expect(await store.read(today)).toContain('- [ ] #[[Take pills]]')
      },
      { timeout: 3000 },
    )
    expect((await store.read(today)).match(/#\[\[Take pills\]\]/g)).toHaveLength(1)

    // Reopening the day adds nothing.
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    await waitFor(() => screen.getByTitle('pages/Welcome.md'))
    fireEvent.click(screen.getByRole('button', { name: 'Today' }))
    await waitFor(() => screen.getByTitle(today))
    expect((await store.read(today)).match(/#\[\[Take pills\]\]/g)).toHaveLength(1)
    vi.unstubAllGlobals()
  })

  // The line is the control (materialize-a-reminder-as-a-task-item): an
  // occurrence the user cannot tick would leave the reminder in the badge with
  // no gesture to clear it.
  it('materializes a single-word reminder as a task item', async () => {
    const tree = buildTree({
      pages: { 'Welcome.md': 'hi' },
      '.folio': { 'reminders.md': '- daily 2026-09-15 #reading\n' },
    })
    render(<App />)
    await openFixture(tree)
    const store = storageOf(tree)

    await waitFor(
      async () => {
        expect(await store.read('journals/2026-09-15.md')).toContain('- [ ] #reading')
      },
      { timeout: 3000 },
    )
    vi.unstubAllGlobals()
  })

  it('does not add a second line when the day is reopened before the save lands', async () => {
    const tree = buildTree({
      pages: { 'Welcome.md': 'hi' },
      '.folio': { 'reminders.md': '- daily 2026-09-15 #[[Take pills]]\n' },
    })
    render(<App />)
    await openFixture(tree)
    const store = storageOf(tree)
    const today = 'journals/2026-09-15.md'

    // Hold the day's write, so the reopen happens while only the draft holds
    // the line and the index does not.
    const write = FileSystemVaultStorage.prototype.write
    let release = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const spy = vi
      .spyOn(FileSystemVaultStorage.prototype, 'write')
      .mockImplementation(async function (this: FileSystemVaultStorage, path, content) {
        if (path === today) await gate
        return write.call(this, path, content)
      })
    try {
      await waitFor(() => expect(editor().content).toContain('- [ ] #[[Take pills]]'))
      // Leave and come back before the debounce fires.
      fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
      fireEvent.click(screen.getByRole('button', { name: 'Today' }))
      await waitFor(() => expect(editor().content).toContain('- [ ] #[[Take pills]]'))
      expect(editor().content.match(/#\[\[Take pills\]\]/g)).toHaveLength(1)

      release()
      await waitFor(async () => {
        expect((await store.read(today)).match(/#\[\[Take pills\]\]/g)).toHaveLength(1)
      })
    } finally {
      spy.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('asks before a day-menu choice replaces an existing reminder', async () => {
    const tree = buildTree({
      pages: { 'Take pills.md': 'pills\n' },
      '.folio': { 'reminders.md': '- daily 2026-09-15 #[[Take pills]]\n' },
    })
    render(<App />)
    await openFixture(tree)
    const store = storageOf(tree)
    fireEvent.click(filesSection().getByRole('button', { name: 'Take pills' }))
    await waitFor(() => screen.getByTitle('pages/Take pills.md'))

    // The day menu chooses only; it never removes.
    fireEvent.contextMenu(dayCell(new Date(2026, 8, 20)))
    expect(screen.queryByRole('menuitem', { name: /^Remove reminder/ })).toBeNull()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Every year' }))

    // The choice waits on a confirmation that names both schedules.
    const dialog = await screen.findByRole('dialog', { name: 'Replace reminder?' })
    expect(dialog.textContent).toContain('every day from September 15, 2026')
    expect(dialog.textContent).toContain('every year from September 20, 2026')

    // Cancelling writes nothing: the daily rule is still the page's rule.
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog', { name: 'Replace reminder?' })).toBeNull()
    expect(await store.read('.folio/reminders.md')).toContain('- daily 2026-09-15 #[[Take pills]]')

    // Confirming replaces it with the chosen rule.
    fireEvent.contextMenu(dayCell(new Date(2026, 8, 20)))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Every year' }))
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }))
    await waitFor(async () => {
      expect(await store.read('.folio/reminders.md')).toContain(
        '- yearly 2026-09-20 #[[Take pills]]',
      )
    })
    expect(await store.read('.folio/reminders.md')).not.toContain('- daily')
    vi.unstubAllGlobals()
  })

  it('keeps the rule when the replacement is dismissed with Escape', async () => {
    const tree = buildTree({
      pages: { 'Take pills.md': 'pills\n' },
      '.folio': { 'reminders.md': '- weekly 2026-09-09 #[[Take pills]]\n' },
    })
    render(<App />)
    await openFixture(tree)
    const store = storageOf(tree)
    fireEvent.click(filesSection().getByRole('button', { name: 'Take pills' }))
    await waitFor(() => screen.getByTitle('pages/Take pills.md'))

    fireEvent.contextMenu(dayCell(new Date(2026, 8, 20)))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Every month' }))
    const dialog = await screen.findByRole('dialog', { name: 'Replace reminder?' })
    fireEvent(dialog, new Event('cancel'))
    expect(screen.queryByRole('dialog', { name: 'Replace reminder?' })).toBeNull()
    expect(await store.read('.folio/reminders.md')).toContain('- weekly 2026-09-09 #[[Take pills]]')
    vi.unstubAllGlobals()
  })

  it('removes a reminder from the page row menu without opening the page', async () => {
    const tree = buildTree({
      pages: { 'Take pills.md': 'pills\n', 'Welcome.md': 'hi' },
      journals: { '2026-09-15.md': 'took them #[[Take pills]]' },
      '.folio': { 'reminders.md': '- daily 2026-09-15 #[[Take pills]]\n' },
    })
    render(<App />)
    await openFixture(tree)
    const store = storageOf(tree)
    fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))
    await waitFor(() => screen.getByTitle('pages/Welcome.md'))

    // The row's own menu removes its page's rule, and the open page is not it.
    fireEvent.contextMenu(filesSection().getByRole('button', { name: 'Take pills' }))
    // The item is the action, with the schedule it would delete as its caption.
    const removal = screen.getByRole('menuitem', { name: 'Remove reminder' })
    expect(within(removal).getByText('every day from September 15, 2026')).toBeTruthy()
    fireEvent.click(removal)

    await waitFor(async () => {
      const rules = await store.read('.folio/reminders.md')
      expect(rules).not.toContain('Take pills')
      expect(rules).toContain('# Reminders')
    })
    // Nothing else moves: the open page, the page itself, and the written day.
    screen.getByTitle('pages/Welcome.md')
    await expect(store.read('pages/Take pills.md')).resolves.toBeDefined()
    expect(await store.read('journals/2026-09-15.md')).toContain('#[[Take pills]]')
    vi.unstubAllGlobals()
  })
})

describe('a ticked reminder line (hide-a-ticked-reminder-from-the-badge)', () => {
  const storageOf = (tree: FakeDirectoryHandle) =>
    new FileSystemVaultStorage(tree as unknown as FileSystemDirectoryHandle)
  const today = 'journals/2026-09-15.md'
  const badge = () => badgeCalls.counts.at(-1)

  beforeEach(() => {
    badgeCalls.counts.length = 0
  })

  it('counts a due reminder and drops it once the day records it as done', async () => {
    const tree = buildTree({
      pages: { 'Take pills.md': 'pills\n' },
      journals: { '2026-09-15.md': '- [ ] #[[Take pills]]\n' },
      '.folio': { 'reminders.md': '- daily 2026-09-15 #[[Take pills]]\n' },
    })
    render(<App />)
    await openFixture(tree)
    const store = storageOf(tree)

    // An unticked item is not a record of action, so the rule still counts.
    await waitFor(() => expect(badge()).toBe(1))

    // Ticking it stops the count once the save lands.
    editor().emitChange('- [x] #[[Take pills]]\n')
    await waitFor(
      async () => {
        expect(await store.read(today)).toContain('- [x] #[[Take pills]]')
      },
      { timeout: 3000 },
    )
    await waitFor(() => expect(badge()).toBe(0))

    // Unticking it brings the reminder back.
    editor().emitChange('- [ ] #[[Take pills]]\n')
    await waitFor(
      async () => {
        expect(await store.read(today)).toContain('- [ ] #[[Take pills]]')
      },
      { timeout: 3000 },
    )
    await waitFor(() => expect(badge()).toBe(1))
    vi.unstubAllGlobals()
  })

  it('drops a reminder the app wrote once the user ticks it', async () => {
    const tree = buildTree({
      pages: { 'Take pills.md': 'pills\n' },
      '.folio': { 'reminders.md': '- daily 2026-09-15 #[[Take pills]]\n' },
    })
    render(<App />)
    await openFixture(tree)
    const store = storageOf(tree)

    // The day opens with the occurrence already written as a task item, so the
    // rule counts until the user ticks it.
    await waitFor(
      async () => {
        expect(await store.read(today)).toContain('- [ ] #[[Take pills]]')
      },
      { timeout: 3000 },
    )
    await waitFor(() => expect(badge()).toBe(1))

    // Ticking the box is the ordinary three-character edit the marker allows.
    editor().emitChange('- [x] #[[Take pills]]\n')
    await waitFor(
      async () => {
        expect(await store.read(today)).toContain('- [x] #[[Take pills]]')
      },
      { timeout: 3000 },
    )
    await waitFor(() => expect(badge()).toBe(0))
    vi.unstubAllGlobals()
  })

  it('drops only the reminder the day records as done', async () => {
    const tree = buildTree({
      pages: { 'Take pills.md': 'pills\n', 'Review inbox.md': 'inbox\n' },
      journals: { '2026-09-15.md': '- [x] #[[Take pills]]\n' },
      '.folio': {
        'reminders.md':
          '- daily 2026-09-15 #[[Take pills]]\n- daily 2026-09-15 #[[Review inbox]]\n',
      },
    })
    render(<App />)
    await openFixture(tree)
    await waitFor(() => expect(badge()).toBe(1))
    vi.unstubAllGlobals()
  })

  it('keeps counting a reminder the day only mentions in prose', async () => {
    const tree = buildTree({
      pages: { 'Take pills.md': 'pills\n' },
      journals: { '2026-09-15.md': 'took them #[[Take pills]]\n' },
      '.folio': { 'reminders.md': '- daily 2026-09-15 #[[Take pills]]\n' },
    })
    render(<App />)
    await openFixture(tree)
    await waitFor(() => expect(badge()).toBe(1))
    vi.unstubAllGlobals()
  })

  it('ignores a done item that names another page', async () => {
    const tree = buildTree({
      pages: { 'Take pills.md': 'pills\n', 'Welcome.md': 'hi' },
      journals: { '2026-09-15.md': '- [x] #[[Welcome]]\n' },
      '.folio': { 'reminders.md': '- daily 2026-09-15 #[[Take pills]]\n' },
    })
    render(<App />)
    await openFixture(tree)
    await waitFor(() => expect(badge()).toBe(1))
    vi.unstubAllGlobals()
  })
})

describe('a one-off that missed its day (carry-and-retire-a-once-reminder)', () => {
  const storageOf = (tree: FakeDirectoryHandle) =>
    new FileSystemVaultStorage(tree as unknown as FileSystemDirectoryHandle)
  const today = 'journals/2026-09-15.md'
  const READABLE_EMPTY = '# Reminders - order is reminder order\n'
  const badge = () => badgeCalls.counts.at(-1)

  beforeEach(() => {
    badgeCalls.counts.length = 0
  })

  it('carries a missed one-off into today and counts it', async () => {
    const tree = buildTree({
      pages: { 'Renew passport.md': 'expires\n' },
      '.folio': { 'reminders.md': '- once 2026-09-12 #[[Renew passport]]\n' },
    })
    render(<App />)
    await openFixture(tree)
    const store = storageOf(tree)

    await waitFor(
      async () => {
        expect(await store.read(today)).toContain('- [ ] #[[Renew passport]]')
      },
      { timeout: 3000 },
    )
    await waitFor(() => expect(badge()).toBe(1))
    vi.unstubAllGlobals()
  })

  it('does not carry a one-off a journal day already records', async () => {
    // The daily rule is the control: it proves the day's materialization ran, so
    // the absence of the one-off's line is a decision, not a missing mount.
    const tree = buildTree({
      pages: { 'Take pills.md': 'pills\n', 'Renew passport.md': 'expires\n' },
      journals: { '2026-09-13.md': '- [ ] #[[Renew passport]]\n' },
      '.folio': {
        'reminders.md':
          '- daily 2026-09-15 #[[Take pills]]\n- once 2026-09-12 #[[Renew passport]]\n',
      },
    })
    render(<App />)
    await openFixture(tree)
    const store = storageOf(tree)

    await waitFor(
      async () => {
        expect(await store.read(today)).toContain('- [ ] #[[Take pills]]')
      },
      { timeout: 3000 },
    )
    expect(await store.read(today)).not.toContain('Renew passport')
    await expect(store.read('.folio/reminders.md')).resolves.toContain('once 2026-09-12')
    vi.unstubAllGlobals()
  })

  it('does not carry a one-off anchored later today', async () => {
    const tree = buildTree({
      pages: { 'Take pills.md': 'pills\n', 'Renew passport.md': 'expires\n' },
      '.folio': {
        'reminders.md':
          '- daily 2026-09-15 #[[Take pills]]\n- once 2026-10-20 #[[Renew passport]]\n',
      },
    })
    render(<App />)
    await openFixture(tree)
    const store = storageOf(tree)

    await waitFor(
      async () => {
        expect(await store.read(today)).toContain('- [ ] #[[Take pills]]')
      },
      { timeout: 3000 },
    )
    expect(await store.read(today)).not.toContain('Renew passport')
    vi.unstubAllGlobals()
  })

  it('retires the rule when the carried line is ticked, keeping the record', async () => {
    const tree = buildTree({
      pages: { 'Renew passport.md': 'expires\n' },
      '.folio': { 'reminders.md': '- once 2026-09-12 #[[Renew passport]]\n' },
    })
    render(<App />)
    await openFixture(tree)
    const store = storageOf(tree)

    // The carried line keeps the reminder pending until it is acted on.
    await waitFor(
      async () => {
        expect(await store.read(today)).toContain('- [ ] #[[Renew passport]]')
      },
      { timeout: 3000 },
    )
    await waitFor(() => expect(badge()).toBe(1))
    await expect(store.read('.folio/reminders.md')).resolves.toContain('once 2026-09-12')

    editor().emitChange('- [x] #[[Renew passport]]\n')
    await waitFor(
      async () => {
        expect(await store.read(today)).toContain('- [x] #[[Renew passport]]')
      },
      { timeout: 3000 },
    )
    await waitFor(() => expect(badge()).toBe(0))

    // The one-off is spent: its rule goes, the line and the page's backlinks stay.
    await waitFor(
      async () => {
        expect(await store.read('.folio/reminders.md')).toBe(READABLE_EMPTY)
      },
      { timeout: 3000 },
    )
    expect(await store.read(today)).toContain('- [x] #[[Renew passport]]')
    await expect(store.read('pages/Renew passport.md')).resolves.toBeDefined()
    vi.unstubAllGlobals()
  })

  it('retires a one-off ticked on its own anchor day', async () => {
    const tree = buildTree({
      pages: { 'Renew passport.md': 'expires\n' },
      '.folio': { 'reminders.md': '- once 2026-09-15 #[[Renew passport]]\n' },
    })
    render(<App />)
    await openFixture(tree)
    const store = storageOf(tree)

    await waitFor(
      async () => {
        expect(await store.read(today)).toContain('- [ ] #[[Renew passport]]')
      },
      { timeout: 3000 },
    )
    editor().emitChange('- [x] #[[Renew passport]]\n')
    await waitFor(
      async () => {
        expect(await store.read('.folio/reminders.md')).toBe(READABLE_EMPTY)
      },
      { timeout: 3000 },
    )
    vi.unstubAllGlobals()
  })

  it('keeps an unticked one-off, a recurring rule, and a later one-off', async () => {
    const tree = buildTree({
      pages: { 'Take pills.md': 'pills\n', 'Renew passport.md': 'expires\n' },
      journals: { '2026-09-15.md': '- [x] #[[Take pills]]\n- [ ] #[[Renew passport]]\n' },
      '.folio': {
        'reminders.md':
          '- daily 2026-09-15 #[[Take pills]]\n- once 2026-09-15 #[[Renew passport]]\n',
      },
    })
    render(<App />)
    await openFixture(tree)
    const store = storageOf(tree)

    // A tick records one day's occurrence, not a schedule, and an unticked line
    // records nothing: only the recurring rule's day is done, so both rules stay.
    await waitFor(
      async () => {
        expect(await store.read('.folio/reminders.md')).toContain('daily 2026-09-15')
      },
      { timeout: 3000 },
    )
    const file = await store.read('.folio/reminders.md')
    expect(file).toContain('once 2026-09-15 #[[Renew passport]]')
    vi.unstubAllGlobals()
  })
})

describe('the session trace (add-session-trace-logs)', () => {
  const traceStore = (tree: FakeDirectoryHandle) =>
    new FileSystemVaultStorage(tree as unknown as FileSystemDirectoryHandle)

  /** The session log paths in a folder, or [] while there is no log directory. */
  async function tracePaths(tree: FakeDirectoryHandle): Promise<string[]> {
    try {
      return await traceStore(tree).list('.folio/logs')
    } catch {
      return []
    }
  }

  /** Every trace line in the folder, across sessions, as one string. */
  async function traceText(tree: FakeDirectoryHandle): Promise<string> {
    const store = traceStore(tree)
    const texts: string[] = []
    for (const path of await tracePaths(tree)) texts.push(await store.read(path))
    return texts.join('\n')
  }

  const lines = (text: string, event: string) =>
    text.split('\n').filter((line) => line.includes(` ${event} {`))

  it('records the session, its save, and none of the page text', async () => {
    render(<App />)
    const tree = await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    editor().emitChange('secret prose of the note')
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull(), { timeout: 3000 })

    await waitFor(
      async () => {
        const text = await traceText(tree)
        expect(text).toContain('session-start')
        expect(text).toContain('scan')
        expect(text).toContain('page-open {"path":"pages/Welcome.md"')
        expect(lines(text, 'edit')).toHaveLength(1)
        expect(lines(text, 'write')[0]).toContain('"path":"pages/Welcome.md"')
      },
      { timeout: 3000 },
    )

    const text = await traceText(tree)
    expect(text).not.toContain('secret prose')
    const paths = await tracePaths(tree)
    expect(paths).toHaveLength(1)
    expect(paths[0]).toMatch(
      /^\.folio\/logs\/\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z-[0-9a-f]{4}\.log$/,
    )
    vi.unstubAllGlobals()
  })

  it('writes one file per folder session', async () => {
    render(<App />)
    const tree = await openFixture()
    await waitFor(async () => expect(await tracePaths(tree)).toHaveLength(1), { timeout: 3000 })

    const home = buildTree({ pages: { 'b.md': 'b' } })
    home.name = 'Home'
    vi.stubGlobal(
      'showDirectoryPicker',
      vi.fn(async () => home as unknown as FileSystemDirectoryHandle),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Add folder' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Open folder Home' }))

    await waitFor(async () => expect(await tracePaths(home)).toHaveLength(1), { timeout: 3000 })
    expect(await tracePaths(tree)).toHaveLength(1)
    await waitFor(
      async () => expect(await traceText(tree)).toContain('"reason":"folder-changed"'),
      { timeout: 3000 },
    )
    vi.unstubAllGlobals()
  })

  it('records a hidden-tab flush with what it carried', async () => {
    render(<App />)
    const tree = await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))
    editor().emitChange('pending at hide')

    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    fireEvent(document, new Event('visibilitychange'))
    await waitFor(
      async () => expect(await traceText(tree)).toContain('flush {"trigger":"hidden","writes":1}'),
      { timeout: 3000 },
    )
    hidden.mockRestore()
    vi.unstubAllGlobals()
  })

  it('records an uncaught error', async () => {
    render(<App />)
    const tree = await openFixture()
    await waitFor(async () => expect(await tracePaths(tree)).toHaveLength(1), { timeout: 3000 })

    window.dispatchEvent(
      new ErrorEvent('error', { message: 'boom', filename: 'app.js', lineno: 7 }),
    )
    await waitFor(
      async () =>
        expect(await traceText(tree)).toContain(
          'error {"message":"boom","source":"app.js","line":7}',
        ),
      { timeout: 3000 },
    )
    vi.unstubAllGlobals()
  })

  it('records one edit line per dirty burst, not one per keystroke', async () => {
    render(<App />)
    const tree = await openFixture()
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome' }))

    // Four keystrokes make one burst, so they make one line: the first
    // keystroke's size, since that is where the burst started.
    for (const text of ['a', 'ab', 'abc', 'abcd']) editor().emitChange(text)

    await waitFor(() => expect(screen.queryByRole('status')).toBeNull(), { timeout: 3000 })
    await waitFor(
      async () => {
        const edits = lines(await traceText(tree), 'edit')
        expect(edits).toHaveLength(1)
        expect(edits[0]).toContain('"bytes":1')
      },
      { timeout: 3000 },
    )
    vi.unstubAllGlobals()
  }, 15000)
})

// remove-the-agent-tool-surface: the surface is gone, and the app must not
// grow it back by accident. A browser that offers the interface is left alone.
describe('no agent tool surface (remove-the-agent-tool-surface)', () => {
  it('registers nothing with the browser model-context interface', async () => {
    const registerTool = vi.fn()
    Object.defineProperty(document, 'modelContext', {
      configurable: true,
      writable: true,
      value: { registerTool },
    })
    try {
      render(<App />)
      await openFixture()
      await screen.findByRole('button', { name: 'Welcome' })
      expect(registerTool).not.toHaveBeenCalled()
      // Nor is there a control that claims to show what an agent did: the
      // record's only producer is gone with the tools.
      expect(screen.queryByRole('button', { name: /^agent: / })).toBeNull()
    } finally {
      Reflect.deleteProperty(document, 'modelContext')
      vi.unstubAllGlobals()
    }
  })
})

describe('diagrams render in every build (release-mermaid-diagrams)', () => {
  it('supplies the editor a drawing runtime with no switch to flip', async () => {
    render(<App />)
    await openFixture()
    const supplied = editor() as unknown as { diagramsSupplied(): unknown }
    expect(supplied.diagramsSupplied()).not.toBeNull()

    // The drawing runtime needs no switch to flip: it ships in every build.
    expect(supplied.diagramsSupplied()).not.toBeNull()
  })
})

describe('spreadsheets in the main pane (open-spreadsheets-in-app)', () => {
  const sheetTree = () =>
    buildTree({
      pages: {
        'Report.md': 'Started the report: [Q3 workbook](assets/q3.xlsx).',
        'Welcome.md': 'Welcome home.',
      },
      journals: { '2026-09-15.md': 'Today.' },
      assets: { 'q3.xlsx': 'xlsx bytes' },
    })

  const openReport = async (tree: FakeDirectoryHandle) => {
    fireEvent.click(filesSection().getByRole('button', { name: 'Report' }))
    await waitFor(() => expect(editor().content).toContain('Q3 workbook'))
    return tree
  }

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('opens a workbook from the Files row in the main pane and records it in the trail', async () => {
    sheetInstances.list.length = 0
    render(<App />)
    const tree = await openFixture(sheetTree())
    await openReport(tree)
    const row = filesSection().getByRole('button', { name: 'q3.xlsx' })
    fireEvent.click(row)

    const sheet = await screen.findByTestId('sheet-view')
    expect(sheet.getAttribute('data-name')).toBe('q3.xlsx')
    expect(sheetInstances.list.at(-1)?.name).toBe('q3.xlsx')
    expect(await sheetInstances.list.at(-1)?.text()).toBe('xlsx bytes')
    // The file's row is the open item, and the editor has left the main pane.
    await waitFor(() => expect(row.getAttribute('aria-current')).toBe('page'))
    expect(screen.queryByRole('main')).toBeNull()

    // The file's bytes are unchanged and the vault gained no file.
    const assetsDir = tree.children.get('assets') as FakeDirectoryHandle
    const file = assetsDir.children.get('q3.xlsx') as FakeFileHandle
    expect(await (await file.getFile()).text()).toBe('xlsx bytes')

    // Back returns to the page; Forward returns to the sheet.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    await waitFor(() => screen.getByRole('main'))
    expect(editor().content).toContain('Q3 workbook')
    fireEvent.click(screen.getByRole('button', { name: 'Forward' }))
    await screen.findByTestId('sheet-view')
  })

  it('opens a workbook from a page Links row', async () => {
    sheetInstances.list.length = 0
    render(<App />)
    const tree = await openFixture(sheetTree())
    await openReport(tree)

    fireEvent.click(links().getByRole('button', { name: 'q3.xlsx' }))
    await screen.findByTestId('sheet-view')
  })

  it('opens a workbook from a search result', async () => {
    sheetInstances.list.length = 0
    render(<App />)
    await openFixture(
      buildTree({
        pages: { 'Report.md': 'no workbook references here' },
        journals: { '2026-09-15.md': 'Today.' },
        assets: { 'q3.xlsx': 'xlsx bytes' },
      }),
    )

    const input = searchInput()
    fireEvent.change(input, { target: { value: 'xlsx' } })
    const option = await screen.findByRole('option', { name: /q3\.xlsx/ })
    fireEvent.click(option)
    await screen.findByTestId('sheet-view')
  })

  it('opens a workbook from an editor link', async () => {
    sheetInstances.list.length = 0
    render(<App />)
    const tree = await openFixture(sheetTree())
    await openReport(tree)

    act(() =>
      (editor() as unknown as { emitSheetLink: (path: string) => void }).emitSheetLink(
        'assets/q3.xlsx',
      ),
    )
    await screen.findByTestId('sheet-view')
  })

  it('opens nothing when the vault cannot read the workbook', async () => {
    sheetInstances.list.length = 0
    render(<App />)
    const tree = await openFixture(sheetTree())
    await openReport(tree)
    const assetsDir = tree.children.get('assets') as FakeDirectoryHandle
    assetsDir.children.delete('q3.xlsx')

    fireEvent.click(filesSection().getByRole('button', { name: 'q3.xlsx' }))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(screen.queryByTestId('sheet-view')).toBeNull()
    expect(screen.getByRole('main')).toBeTruthy()
    expect(editor().content).toContain('Q3 workbook')
  })

  it('a read that lands after another open changes nothing', async () => {
    sheetInstances.list.length = 0
    render(<App />)
    const tree = await openFixture(sheetTree())
    await openReport(tree)

    let resolveRead: (blob: Blob) => void = () => {}
    const readBinary = FileSystemVaultStorage.prototype.readBinary
    const spy = vi
      .spyOn(FileSystemVaultStorage.prototype, 'readBinary')
      .mockImplementation(function (this: FileSystemVaultStorage, path: string) {
        if (path === 'assets/q3.xlsx') {
          return new Promise<Blob>((resolve) => {
            resolveRead = resolve
          })
        }
        return readBinary.call(this, path)
      })
    try {
      fireEvent.click(filesSection().getByRole('button', { name: 'q3.xlsx' }))
      fireEvent.click(filesSection().getByRole('button', { name: 'Welcome' }))
      await waitFor(() => expect(editor().content).toContain('Welcome home.'))
      await act(async () => resolveRead(new Blob(['xlsx bytes'])))
      await act(async () => {
        await Promise.resolve()
      })
      expect(screen.queryByTestId('sheet-view')).toBeNull()
      expect(screen.getByRole('main')).toBeTruthy()
    } finally {
      spy.mockRestore()
    }
  })

  it('The shipped build opens the sheet view', async () => {
    sheetInstances.list.length = 0
    render(<App />)
    const tree = await openFixture(sheetTree())
    await openReport(tree)

    const row = filesSection().getByRole('button', { name: 'q3.xlsx' })
    fireEvent.click(row)
    const sheet = await screen.findByTestId('sheet-view')
    expect(sheet.getAttribute('data-name')).toBe('q3.xlsx')
    expect(await sheetInstances.list.at(-1)?.text()).toBe('xlsx bytes')
    await waitFor(() => expect(row.getAttribute('aria-current')).toBe('page'))
  })
})

describe('HTML files in the main pane (open-html-files-in-app)', () => {
  const htmlTree = () =>
    buildTree({
      pages: {
        'Report.md': 'Started the report: [Report page](assets/report.html).',
        'Welcome.md': 'Welcome home.',
      },
      journals: { '2026-09-15.md': 'Today.' },
      assets: { 'report.html': '<p>HTML bytes</p>' },
    })

  const openReport = async (tree: FakeDirectoryHandle) => {
    // Let the folder's auto-opened journal settle before navigating, so the
    // trail records both the journal and the page the test opens next.
    await waitFor(() => expect(editor().content).toContain('Today.'))
    fireEvent.click(filesSection().getByRole('button', { name: 'Report' }))
    await waitFor(() => expect(editor().content).toContain('Report page'))
    return tree
  }

  const runDownload = () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const create = URL.createObjectURL
    const revoke = URL.revokeObjectURL
    const created = vi.fn(() => 'blob:html')
    URL.createObjectURL = created
    URL.revokeObjectURL = vi.fn()
    return {
      click,
      created,
      restore: () => {
        click.mockRestore()
        URL.createObjectURL = create
        URL.revokeObjectURL = revoke
      },
    }
  }

  beforeEach(() => {
    features.html = true
    htmlInstances.list.length = 0
  })

  afterEach(() => {
    features.html = false
    localStorage.clear()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('A Files row opens the HTML view', async () => {
    render(<App />)
    const tree = await openFixture(htmlTree())
    await openReport(tree)
    const row = filesSection().getByRole('button', { name: 'report.html' })
    fireEvent.click(row)

    const view = await screen.findByTestId('html-view')
    expect(view.getAttribute('data-name')).toBe('report.html')
    expect(await htmlInstances.list.at(-1)?.text()).toBe('<p>HTML bytes</p>')
    await waitFor(() => expect(row.getAttribute('aria-current')).toBe('page'))
    expect(screen.queryByRole('main')).toBeNull()
    expect(await htmlInstances.list.at(-1)?.text()).toBe('<p>HTML bytes</p>')
  })

  it('An HTML file opens in the HTML view', async () => {
    render(<App />)
    await openFixture(
      buildTree({
        pages: { 'Welcome.md': 'Welcome home.' },
        journals: { '2026-09-15.md': 'Today.' },
        assets: { 'letter.htm': '<p>Legacy HTML</p>' },
      }),
    )
    const row = filesSection().getByRole('button', { name: 'letter.htm' })
    fireEvent.click(row)
    await screen.findByTestId('html-view')
    await waitFor(() => expect(row.getAttribute('aria-current')).toBe('page'))
    expect(await htmlInstances.list.at(-1)?.text()).toBe('<p>Legacy HTML</p>')
  })

  it('A page link opens the HTML view', async () => {
    render(<App />)
    const tree = await openFixture(htmlTree())
    await openReport(tree)
    act(() =>
      (editor() as unknown as { emitHtmlLink: (path: string) => void }).emitHtmlLink(
        'assets/report.html',
      ),
    )
    await screen.findByTestId('html-view')
    expect(editor().content).toContain('Report page')
  })

  it("A page's HTML link opens the HTML view", async () => {
    render(<App />)
    const tree = await openFixture(htmlTree())
    await openReport(tree)
    fireEvent.click(links().getByRole('button', { name: 'report.html' }))
    await screen.findByTestId('html-view')
    expect(editor().content).toContain('Report page')
  })

  it('An HTML file row opens the HTML view', async () => {
    render(<App />)
    const tree = await openFixture(htmlTree())
    await openReport(tree)
    fireEvent.click(links().getByRole('button', { name: 'report.html' }))
    await screen.findByTestId('html-view')
    // Let the trail effect record the open before stepping back.
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    await waitFor(() => expect(screen.getByRole('main')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Forward' }))
    await screen.findByTestId('html-view')
  })

  it('Back and Forward reopen the HTML view', async () => {
    render(<App />)
    const tree = await openFixture(htmlTree())
    await openReport(tree)
    fireEvent.click(filesSection().getByRole('button', { name: 'report.html' }))
    await screen.findByTestId('html-view')
    // Let the trail effect record the open before stepping back.
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    await waitFor(() => expect(editor().content).toContain('Report page'))
    fireEvent.click(screen.getByRole('button', { name: 'Forward' }))
    await screen.findByTestId('html-view')
  })

  it('A search result opens the HTML view', async () => {
    render(<App />)
    await openFixture(
      buildTree({
        pages: { 'Report.md': 'no html references here' },
        journals: { '2026-09-15.md': 'Today.' },
        assets: { 'report.html': '<p>HTML bytes</p>' },
      }),
    )
    fireEvent.change(searchInput(), { target: { value: 'report.html' } })
    const option = await screen.findByRole('option', { name: /report\.html/ })
    fireEvent.click(option)
    await screen.findByTestId('html-view')
  })

  it('An HTML file result opens the HTML view', async () => {
    render(<App />)
    await openFixture(
      buildTree({
        pages: { 'Report.md': 'no html references here' },
        journals: { '2026-09-15.md': 'Today.' },
        assets: { 'report.htm': '<p>HTML bytes</p>' },
      }),
    )
    fireEvent.change(searchInput(), { target: { value: 'report.htm' } })
    const option = await screen.findByRole('option', { name: /report\.htm/ })
    fireEvent.click(option)
    await screen.findByTestId('html-view')
  })

  it("The open HTML file's row is active", async () => {
    render(<App />)
    const tree = await openFixture(htmlTree())
    await openReport(tree)
    const row = filesSection().getByRole('button', { name: 'report.html' })
    fireEvent.click(row)
    await screen.findByTestId('html-view')
    await waitFor(() => expect(row.getAttribute('aria-current')).toBe('page'))
  })

  it('Opening an HTML file writes nothing', async () => {
    render(<App />)
    const tree = await openFixture(htmlTree())
    await openReport(tree)
    const assetsDir = tree.children.get('assets') as FakeDirectoryHandle
    const file = assetsDir.children.get('report.html') as FakeFileHandle
    fireEvent.click(filesSection().getByRole('button', { name: 'report.html' }))
    await screen.findByTestId('html-view')
    expect(await (await file.getFile()).text()).toBe('<p>HTML bytes</p>')
    expect(assetsDir.children.size).toBe(1)
  })

  it('A missing HTML file opens nothing', async () => {
    render(<App />)
    const tree = await openFixture(htmlTree())
    await openReport(tree)
    const assetsDir = tree.children.get('assets') as FakeDirectoryHandle
    assetsDir.children.delete('report.html')
    fireEvent.click(filesSection().getByRole('button', { name: 'report.html' }))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(screen.queryByTestId('html-view')).toBeNull()
    expect(screen.getByRole('main')).toBeTruthy()
  })

  it('A malformed HTML file opens in the HTML view', async () => {
    render(<App />)
    await openFixture(
      buildTree({
        pages: { 'Welcome.md': 'Welcome home.' },
        journals: { '2026-09-15.md': 'Today.' },
        assets: { 'broken.html': '<div><p>broken' },
      }),
    )
    fireEvent.click(filesSection().getByRole('button', { name: 'broken.html' }))
    await screen.findByTestId('html-view')
    expect(await htmlInstances.list.at(-1)?.text()).toBe('<div><p>broken')
  })

  it('With the gate off an HTML file downloads', async () => {
    features.html = false
    const download = runDownload()
    try {
      render(<App />)
      const tree = await openFixture(htmlTree())
      await openReport(tree)
      fireEvent.click(filesSection().getByRole('button', { name: 'report.html' }))
      await waitFor(() => expect(download.click).toHaveBeenCalled())
      expect(screen.queryByTestId('html-view')).toBeNull()
      expect(htmlInstances.list.length).toBe(0)
    } finally {
      download.restore()
    }
  })

  it('Prerelease mode turns the HTML view on', async () => {
    features.html = false
    render(<App />)
    const tree = await openFixture(htmlTree())
    await openReport(tree)
    fireEvent.click(screen.getByRole('button', { name: 'Prerelease features' }))
    fireEvent.click(filesSection().getByRole('button', { name: 'report.html' }))
    await screen.findByTestId('html-view')
  })

  it('The mode enables a gated feature', async () => {
    features.html = false
    render(<App />)
    const tree = await openFixture(htmlTree())
    await openReport(tree)
    fireEvent.click(screen.getByRole('button', { name: 'Prerelease features' }))
    act(() =>
      (editor() as unknown as { emitHtmlLink: (path: string) => void }).emitHtmlLink(
        'assets/report.html',
      ),
    )
    await screen.findByTestId('html-view')
  })

  it('Turning the mode off closes the open HTML file', async () => {
    features.html = false
    render(<App />)
    const tree = await openFixture(htmlTree())
    await openReport(tree)
    const toggle = screen.getByRole('button', { name: 'Prerelease features' })
    fireEvent.click(toggle)
    fireEvent.click(filesSection().getByRole('button', { name: 'report.html' }))
    await screen.findByTestId('html-view')
    const editorsBefore = editorInstances.list.length
    fireEvent.click(toggle)
    await waitFor(() => expect(screen.queryByTestId('html-view')).toBeNull())
    await waitFor(() => expect(screen.getByRole('main')).toBeTruthy())
    // No editor was mounted for the hidden HTML path: only the home journal's.
    expect(editorInstances.list.length).toBe(editorsBefore + 1)
    await waitFor(() => expect(editor().content).toContain('Today.'))
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    await waitFor(() => expect(editor().content).toContain('Report page'))
    expect(screen.queryByTestId('html-view')).toBeNull()
  })

  it('Turning the mode off keeps the current page and prunes the HTML trail', async () => {
    features.html = false
    render(<App />)
    const tree = await openFixture(htmlTree())
    await openReport(tree)
    const toggle = screen.getByRole('button', { name: 'Prerelease features' })
    fireEvent.click(toggle)
    fireEvent.click(filesSection().getByRole('button', { name: 'report.html' }))
    await screen.findByTestId('html-view')
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    await waitFor(() => expect(editor().content).toContain('Report page'))
    fireEvent.click(toggle)
    await waitFor(() => expect(editor().content).toContain('Report page'))
    await act(async () => {})
    // Forward no longer points at the hidden HTML view.
    expect((screen.getByRole('button', { name: 'Forward' }) as HTMLButtonElement).disabled).toBe(
      true,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    await waitFor(() => expect(editor().content).toContain('Today.'))
  })

  it('Turning the mode off restores the shipped behavior', async () => {
    features.html = false
    const download = runDownload()
    try {
      render(<App />)
      const tree = await openFixture(htmlTree())
      await openReport(tree)
      const toggle = screen.getByRole('button', { name: 'Prerelease features' })
      fireEvent.click(toggle)
      fireEvent.click(toggle)
      fireEvent.click(filesSection().getByRole('button', { name: 'report.html' }))
      await waitFor(() => expect(download.click).toHaveBeenCalled())
      expect(screen.queryByTestId('html-view')).toBeNull()
    } finally {
      download.restore()
    }
  })

  it('The mode writes no vault file', async () => {
    features.html = false
    render(<App />)
    const tree = await openFixture(htmlTree())
    await openReport(tree)
    const write = vi.spyOn(FileSystemVaultStorage.prototype, 'write')
    fireEvent.click(screen.getByRole('button', { name: 'Prerelease features' }))
    expect(localStorage.getItem('folio.prerelease')).toBe('1')
    expect(vaultWrites(write)).toEqual([])
  })
})
