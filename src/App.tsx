import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Sidebar, type SidebarHandle, type SidebarRow } from './components/Sidebar'
import { EditorPane, type EditorPaneHandle } from './components/EditorPane'
import { MetaPanel, type LinkRow } from './components/MetaPanel'
import { ShortcutsList } from './components/ShortcutsList'
import { FolderRail } from './components/FolderRail'
import { PaneCollapseToggle } from './components/PaneCollapseToggle'
import { SearchSpotlight } from './components/SearchSpotlight'
import { SearchResultsView } from './components/SearchResultsView'
import { ConfirmReminderReplace } from './components/ConfirmReminderReplace'
import { ConfirmReload } from './components/ConfirmReload'
import { StatusBar } from './components/StatusBar'
import { CompactBar } from './components/CompactBar'
import { CompactNavBar } from './components/CompactNavBar'
import { saveStateLabel } from './components/saveLabel'
import type { RowMenuItem } from './components/RowContextMenu'
import { Tour } from './components/Tour'
import { PresentationView } from './components/PresentationView'
import {
  journalRows,
  orderedPageRows,
  pageBacklinks,
  pageForwardlinks,
  pagesReferencingBoard,
  recordedElsewhere,
  sidebarListing,
  unreferencedRules,
} from './rows'
import { DraftStore } from './editor/drafts'
import { BoardView } from './editor/boardView'
import { SheetView } from './editor/sheetView'
import { HtmlView } from './editor/htmlView'
import { chordToKeyEventInit } from './editor/chord'
import { deriveContents } from './vault/contents'
import { copyDroppedFiles } from './vault/assets'
import { samePageText, withTrailingBlankLine } from './vault/trailing'
import { isBoardTarget, isHtmlTarget, isSheetTarget, openVaultPath } from './vault/assetOpen'
import { baseName } from './vault/link'
import {
  boardToken,
  isBoardReferenceable,
  isReferenceable,
  referenceToken,
  type ReferenceKind,
} from './vault/parse'
import { EMPTY_TRAIL, appendTrail, canStep, stepTrail, trailPath, type Trail } from './history'
import { placeOf, prunePlaces, rememberPlace } from './places'
import { useCompact } from './compact'
import { useCompactRouting } from './compactRouting'
import { useToday } from './useToday'
import { useWriters } from './useWriters'
import { useVault } from './vault/useVault'
import { createDemoVault, DEMO_ID, DEMO_NAME, DEMO_WELCOME_PATH } from './demo/content'
import { useIndex } from './vault/useIndex'
import { createSessionTrace, describeError } from './trace/session'
import { usePresentation } from './usePresentation'
import { useDelayedFlag } from './useDelayedFlag'
import { describeSchedule } from './components/recurrences'
import { version } from '../package.json'
import { canOpenFolders } from './vault/fs'
import {
  boardStem,
  journalDate,
  journalDayPath,
  kindOf,
  localDayString,
  resolveBoardPath,
  resolveReferencePath,
  stem,
  type IndexPage,
} from './vault/index'
import { doneTargets, dueRules, type Recurrence, type ReminderRule } from './vault/reminders'
import { syncAppBadge } from './badge'
import { features } from './features'
import { usePrerelease } from './prerelease'
import {
  boardCandidates,
  candidateNames,
  fileCandidates,
  suggestBoards,
  suggestFiles,
  suggestPages,
  type Suggestion,
} from './vault/suggest'
import { assetSearchDoc, boardSearchDoc, type SearchResult } from './search/core'
import { useSearchRunner } from './search/runner'

/** One shared empty assets list for the no-graph state (add-asset-navigation):
 *  the sidebar is memoized, so a fresh [] on every render would defeat the memo
 *  while the index builds. */
const EMPTY_ASSETS: string[] = []

/** One shared empty boards list, for the same reason as `EMPTY_ASSETS`. */
const EMPTY_BOARDS: string[] = []

/** No vault, no record of anything: the no-graph instance of the reminder
 *  predicate, shared so it is one identity across renders. */
const NOT_RECORDED = () => false

/** The trail without HTML entries (open-html-files-in-app): when the HTML gate
 *  turns off, the trail must not keep pointing Back/Forward at a view the app
 *  no longer opens. The cursor stays on the current entry when it survives;
 *  otherwise it moves to the last remaining entry. */
function withoutHtmlTrail(trail: Trail): Trail {
  if (!trail.entries.some((path) => isHtmlTarget(path))) return trail
  const current = trailPath(trail)
  const entries = trail.entries.filter((path) => !isHtmlTarget(path))
  if (entries.length === 0) return EMPTY_TRAIL
  const at = current === null ? -1 : entries.indexOf(current)
  return { entries, cursor: at === -1 ? entries.length - 1 : at }
}

function App() {
  const { status, folders, activeId, addFolder, addVirtualFolder, activate, closeFolder, goHome } =
    useVault()
  // Browser capability (warn-unsupported-browser): probed once per render and
  // spent twice — the rail's add control exists only where the picker does,
  // and the brand screen states the requirement where it does not.
  const canOpen = canOpenFolders()
  const activeFolder = folders.find((f) => f.id === activeId)
  // The guided demo is a virtual vault (add-guided-demo): no handle, no stored
  // row, and a Welcome page as its home. `demoFolder` is the listed row while
  // the demo is open, so a second open reuses its session contents instead of
  // reseeding.
  const demoFolder = folders.find((f) => f.demo)
  const demoActive = activeFolder?.demo === true
  // The session trace (add-session-trace-logs, released by
  // release-the-session-trace): one file per folder session in `.folio/logs/`,
  // created per storage so opening a folder or re-granting it keeps one
  // identifiable session. A demo vault has no folder to write into, so it is
  // never traced.
  const rawStorage = activeFolder?.storage
  const demoVault = activeFolder?.demo === true
  const session = useMemo(
    () => (rawStorage && !demoVault ? createSessionTrace(rawStorage) : null),
    [rawStorage, demoVault],
  )
  // Every read and write of the vault's notes goes through the traced storage,
  // so the log sees the whole conversation with the folder (design D1).
  const storage = session?.storage ?? rawStorage
  const { graph, savePage, saveBoard, pins, reminders, saveReminders, reloadPage, togglePin } =
    useIndex(storage, session ?? undefined)
  // Prerelease mode (restored for open-html-files-in-app): an app-level browser
  // preference that turns on features which ship behind a build-time flag. The
  // effective HTML gate is the build flag or the mode, computed once and passed
  // to every surface that reads it.
  const [prerelease, setPrerelease] = usePrerelease()
  const htmlEnabled = features.html || prerelease
  // The session opens with the folder and ends when the folder goes away.
  // `start` and `end` are idempotent, so React's StrictMode double mount writes
  // one file and one header.
  useEffect(() => {
    if (!session) return
    session.start({ version, folder: activeFolder?.name ?? '', ua: navigator.userAgent })
    return () => {
      void session.end('folder-changed')
    }
  }, [session, activeFolder?.name])
  const [activePath, setActivePath] = useState<string | null>(null)
  // The pending spreadsheet read (open-spreadsheets-in-app): the path of the
  // read in flight, or null. Another open or a folder switch clears it, so a
  // read that lands late opens nothing.
  const pendingSheet = useRef<string | null>(null)
  // The pending HTML read (open-html-files-in-app): same guard as a sheet.
  const pendingHtml = useRef<string | null>(null)
  // Session trail of the pages opened so far, plus the cursor marking the open
  // one (add-history-navigation). In memory only, and cleared when the active
  // folder changes (design D3/D5): every route into a page funnels through
  // activePath, so one effect below records them all without touching each
  // handler.
  const [trail, setTrail] = useState<Trail>(EMPTY_TRAIL)
  // Where each page was left (restore-the-place-you-left): the half of returning
  // the trail cannot carry, because an offset moves on every scroll frame and
  // the trail is state. A ref, so a scroll writes one number and renders nothing
  // (AGENTS.md: the keystroke budget), pruned against the trail below.
  const places = useRef(new Map<string, number>())
  // The place a step landed on, handed to the pane that mounts for it and
  // cleared once that open has been recorded. Null for every other open, which
  // is what keeps a fresh navigation at the top (design D4/D5).
  const [stepPlace, setStepPlace] = useState<{ path: string; top: number } | null>(null)
  // Pane mode (search-results-view): the main slot hosts either a page (the
  // editor) or the transient full-results view. ActivePath is untouched in
  // results mode, so closing it returns to the previously open page. Board and
  // sheet and HTML modes (open-spreadsheets-in-app, open-html-files-in-app)
  // host a vault item instead: their path is the activePath, as a page's is.
  const [mode, setMode] = useState<'page' | 'results' | 'board' | 'sheet' | 'html'>('page')
  // The open sheet's bytes, wrapped as the File the viewer reads. Set together
  // with the sheet mode; cleared when another item opens so the workbook's bytes
  // are released.
  const [sheet, setSheet] = useState<{ path: string; file: File } | null>(null)
  // The open HTML file's bytes, wrapped as the File HtmlView reads. Set with
  // HTML mode and cleared when another item opens.
  const [htmlFile, setHtmlFile] = useState<{ path: string; file: File } | null>(null)
  // The no-folder Logseq import (add-logseq-import): the whole flow's view state.
  // Non-null means the center pane hosts the import instead of the editor.
  // Mirror of the latest landed search run (search-results-view): SearchBox
  // owns the Fuse and the debounce, and reports the uncapped result set up;
  // this feeds the results pane and stays current for the see-all handoff.
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<SearchResult[]>([])
  // The blocks something asked to locate (mark-search-matches-on-the-page,
  // frame-every-matching-block), with the page they belong to and a nonce so
  // locating the same blocks twice re-triggers the frames. The page is carried
  // because the frames belong to it rather than to the visit: leaving the page
  // and coming back finds them still framed, and a page that was never located
  // is never framed. A search result names every block holding a match; a
  // Contents row names one. Null until something is located.
  const [matchHighlight, setMatchHighlight] = useState<{
    path: string
    blocks: number[]
    nonce: number
  } | null>(null)
  // The search spotlight (replace-header-with-spotlight): a modal overlay App
  // owns. The chord listener and the rail's search trigger both set it; a
  // selection, Escape, or a backdrop click clears it.
  const [searchOpen, setSearchOpen] = useState(false)
  // The app tour (add-app-tour): a modal overlay App owns, opened from the
  // rail's tour control on wide viewports. Session-only; nothing is written.
  const [tourOpen, setTourOpen] = useState(false)
  // Pane collapse (add-collapsible-sidebars): session-only, so a reload brings
  // both panes back. The classes on the shell zero the pane's grid track,
  // which only the workspace grid reads.
  const [leftCollapsed, setLeftCollapsed] = useState(false)
  const [rightCollapsed, setRightCollapsed] = useState(false)
  // The compact shell (add-compact-mobile-shell, design D3/D6): which of its
  // three views is shown, one at a time, and how it is chosen, live in
  // `compactRouting.ts`; App hands it the landing facts and reads the view back.
  const compact = useCompact()
  // The tour is part of the guided demo (tour-lives-in-the-demo): the rail's
  // bottom slot carries it while the demo vault is the active folder, and only
  // above the compact breakpoint, where the tour exists at all. Every other
  // state leaves that slot to the feedback control.
  const onTour = demoActive && !compact ? () => setTourOpen(true) : undefined
  // The calendar's Today re-anchor tick (move-nav-controls-to-the-sidebar):
  // Today lives in the sidebar's navigation row, directly above the calendar it
  // re-anchors. App owns the tick and passes it down; it changes only on a
  // Today activation, so it never touches the keystroke path.
  const [todayTick, setTodayTick] = useState(0)
  // The local day, re-read at local midnight and on wake (useToday). App passes
  // it down so the calendar's today marking and the day menu's past-day guard
  // agree, and neither goes stale in a session left open overnight.
  const today = useToday()
  // Last content shown for the open path: if the file vanished in a
  // refresh, keep showing it instead of yanking the page (design D6).
  const lastKnown = useRef<IndexPage | null>(null)

  const resetSearch = useCallback(() => {
    setSearchQuery('')
    setSearchResults([])
    setSearchOpen(false)
    setMode('page')
  }, [])

  // Leave the open page behind: no page, no last-known fallback, and no results
  // view. A folder switch, a folder add, and the folder-change effect all start
  // here. Stable identity so the folder-change effect runs only on folder change.
  const resetOpenPage = useCallback(() => {
    pendingSheet.current = null
    setSheet(null)
    pendingHtml.current = null
    setHtmlFile(null)
    setActivePath(null)
    lastKnown.current = null
    resetSearch()
  }, [resetSearch])

  // Open the guided demo (add-guided-demo, design D2/D6). The seed is built
  // only when no demo row exists, so a second activation returns to the same
  // session copy; nothing here asks for a folder, a permission, or a handle.
  const handleDemo = useCallback(() => {
    resetOpenPage()
    if (demoFolder) {
      void activate(demoFolder.id)
      return
    }
    void addVirtualFolder({
      id: DEMO_ID,
      name: DEMO_NAME,
      storage: createDemoVault(),
      demo: true,
    })
  }, [activate, addVirtualFolder, demoFolder, resetOpenPage])

  // Per-page drafts (design C1): session-scoped edit state; mutations bump
  // a render version so the editor's initial content and the indicator
  // update. useState holds the store so render reads need no ref.
  const [drafts] = useState(() => new DraftStore())
  const [draftVersion, setDraftVersion] = useState(0)
  // The draft render version's bump, stable so the writer hook's effect keys
  // on the folder and not on it.
  const bumpDraftVersion = useCallback(() => setDraftVersion((v) => v + 1), [])
  const [boardScene, setBoardScene] = useState<string | null>(null)
  // The editor, reached through its one-method handle so the reference's rows
  // can apply a key combination (apply-shortcuts-on-click, design D8).
  const editorRef = useRef<EditorPaneHandle | null>(null)
  // A Back or Forward step changes the open page without being a navigation
  // (add-history-navigation, D2): the recording effect below skips the append
  // it would otherwise make, and clears this again. Steps always change the
  // open page, so the effect always runs to consume it.
  const stepped = useRef(false)
  // Focus follows the view (design D1): the routing hook restores focus when
  // the compact shell returns to the editor, and only App can hand it the
  // editor. Stable identity, so the hook's focus effect keys on the view.
  const focusEditorRef = useCallback(() => editorRef.current?.focus(), [])

  // The two debounced writers (design C1/C2, add-whiteboards D7) live in
  // `useWriters`: the page writer over the drafts, the board writer over the
  // open board's scene, and the flush that carries both out when the tab goes
  // away. App hands it the folder's storage, the write-through paths, and the
  // draft version's bump, and reads back the board's save state. Declared
  // before the handlers that schedule or baseline through it.
  const { schedulePage, cancelPage, scheduleBoard, boardSaveState, boardOpened } = useWriters({
    drafts,
    storage: activeFolder?.storage,
    savePage,
    saveBoard,
    session,
    bumpDraftVersion,
  })

  // The compact landing and routing (design D6, make-the-app-usable-on-a-
  // phone): the shown view, the two-step reveal/locate flows, and the device's
  // Back all live in the routing hook; App supplies the landing facts and the
  // focus restore, because only App knows what is open and who holds focus.
  // Declared before the handlers that dismiss the chosen view, so they can
  // name the setter in their dependencies without reading it early.
  const mainPaneHasItem = activePath !== null || mode !== 'page'
  const itemKey = JSON.stringify([activePath, mode])
  const { compactView, setChosenView, showCompactView, selectCompactView } = useCompactRouting({
    compact,
    restoring: status === 'restoring',
    hasItem: mainPaneHasItem,
    noFolder: activeFolder?.storage === undefined,
    itemKey,
    focusEditor: focusEditorRef,
  })

  const handleActivate = (id: string) => {
    // Switching folders resets the open page (F5); re-granting the already
    // active folder is not a switch, so it keeps the page.
    if (id !== activeId) resetOpenPage()
    void activate(id)
  }

  // Stable identity so the memoized Sidebar can skip re-rendering on every
  // keystroke (add-page-history, design D8). The memo only bails while this
  // keeps its identity, so it must depend on exactly what it reads: the index
  // (which changes on save/refresh) and the draft store (session state) - and
  // never on the open page, which it does not read.
  const handleSelect = useCallback(
    (path: string, blocks: number[] = []) => {
      // The compact shell's shelf view gives way to the item it selects, even
      // when that item is already open: a row is a navigation, and tapping it
      // must show the page rather than leave the list in front of it.
      setChosenView(null)
      // Opening anything leaves the results view (search-results-view); the
      // spotlight keeps the query, so its see-all row returns to it later.
      setMode('page')
      pendingSheet.current = null
      setSheet(null)
      pendingHtml.current = null
      setHtmlFile(null)
      lastKnown.current = null
      setActivePath(path)
      // Baseline the draft against the index's content for this page. An
      // existing draft (unsaved edits from earlier in the session) wins.
      const draft = drafts.open(path, graph?.pages.get(path)?.content ?? '')
      session?.event('info', 'page-open', { path, bytes: draft.content.length })
      setDraftVersion((v) => v + 1)
      // A search result names the blocks to frame. A navigation that names none
      // leaves any frame alone (frame-the-located-block): the frames are
      // replaced by a later locate, not by leaving the page they belong to.
      if (blocks.length > 0) {
        setMatchHighlight((prev) => ({ path, blocks, nonce: (prev?.nonce ?? 0) + 1 }))
      }
    },
    [graph, drafts, session, setChosenView],
  )

  // Locating a heading from the Contents section (add-page-contents): set the
  // same state a search result sets, so the editor scrolls and frames the block.
  // A heading is one block, so this caller passes one. It never re-opens the
  // page, so the draft and caret are untouched and nothing is written.
  const handleLocate = useCallback(
    (block: number) => {
      if (activePath === null) return
      setMatchHighlight((prev) => ({
        path: activePath,
        blocks: [block],
        nonce: (prev?.nonce ?? 0) + 1,
      }))
    },
    [activePath],
  )

  // The open path, read by callbacks that resolve after an await: a read that
  // started for one board or page must not act once another is open.
  const activePathRef = useRef(activePath)
  /* oxlint-disable-next-line react/refs */
  activePathRef.current = activePath

  // Opening a board (add-whiteboards, design D5): the main pane switches to the
  // board editor and the board's text is read once into `boardScene`. The path
  // is the open thing's identity, exactly as a page path is, so the trail
  // records it and Back/Forward reopen it (page-history). A board with no file
  // yet opens blank; its file is written by the first save (design D3).
  const handleOpenBoard = useCallback(
    (path: string) => {
      // Same rule as handleSelect: a board row shows the board.
      setChosenView(null)
      setMode('board')
      pendingSheet.current = null
      setSheet(null)
      pendingHtml.current = null
      setHtmlFile(null)
      lastKnown.current = null
      setActivePath(path)
      boardOpened()
      setBoardScene(null)
      const store = storage
      if (!store) {
        setBoardScene('')
        return
      }
      // A read that lands after another board opened is discarded: its scene
      // belongs to a board that is no longer on screen, and applying it would
      // show (and save) the wrong board's elements under the open path.
      void store
        .read(path)
        .then((text) => {
          if (activePathRef.current === path) setBoardScene(text)
        })
        .catch(() => {
          if (activePathRef.current === path) setBoardScene('')
        })
    },
    [storage, setChosenView, boardOpened],
  )

  // Opening an Excel workbook (open-spreadsheets-in-app): read its bytes through
  // the storage seam, and only once they land make the sheet the open item in
  // the main pane. Reading first means a file the vault cannot read opens
  // nothing and leaves the app as it was. The pending path is cleared by any
  // other open, so a late read never hijacks the pane; `stepped` is cleared on
  // failure so a failed Back/Forward step does not swallow the next
  // navigation's trail entry.
  const handleOpenSheet = useCallback(
    (path: string) => {
      const store = storage
      if (!store) return
      pendingHtml.current = null
      setHtmlFile(null)
      pendingSheet.current = path
      void store.readBinary(path).then(
        (blob) => {
          if (pendingSheet.current !== path) return
          pendingSheet.current = null
          const name = baseName(path)
          const file = blob instanceof File && blob.name === name ? blob : new File([blob], name)
          setChosenView(null)
          setMode('sheet')
          lastKnown.current = null
          setActivePath(path)
          setSheet({ path, file })
        },
        () => {
          if (pendingSheet.current !== path) return
          pendingSheet.current = null
          stepped.current = false
        },
      )
    },
    [storage, setChosenView],
  )

  // Opening an HTML file (open-html-files-in-app): read its bytes through the
  // storage seam and only once they land make it the open item in the main pane.
  // A file the vault cannot read opens nothing; the pending path stops a late
  // read from hijacking a newer open.
  const handleOpenHtml = useCallback(
    (path: string) => {
      if (!htmlEnabled) return
      const store = storage
      if (!store) return
      pendingSheet.current = null
      setSheet(null)
      pendingHtml.current = path
      void store.readBinary(path).then(
        (blob) => {
          if (pendingHtml.current !== path) return
          pendingHtml.current = null
          const name = baseName(path)
          const file = blob instanceof File && blob.name === name ? blob : new File([blob], name)
          setChosenView(null)
          setMode('html')
          lastKnown.current = null
          setActivePath(path)
          setHtmlFile({ path, file })
        },
        () => {
          if (pendingHtml.current !== path) return
          pendingHtml.current = null
          stepped.current = false
        },
      )
    },
    [htmlEnabled, storage, setChosenView],
  )

  // A board reference badge names a board; resolve the name in the board
  // namespace (never the page one) to the path it names, or the path it would
  // create (add-whiteboards, design D2/D3).
  const handleOpenBoardName = useCallback(
    (name: string) => {
      if (!graph) return
      handleOpenBoard(resolveBoardPath(name, graph.boardsByName))
    },
    [graph, handleOpenBoard],
  )

  // A trail entry is a page path, a board path, a spreadsheet path, or an HTML
  // path; the extension decides which (add-whiteboards: the extension decides
  // the view; open-spreadsheets-in-app adds the sheet view and
  // open-html-files-in-app adds the HTML view while its gate is on).
  const handleOpenPath = useCallback(
    (path: string) => {
      if (isBoardTarget(path)) handleOpenBoard(path)
      else if (isSheetTarget(path)) handleOpenSheet(path)
      else if (htmlEnabled && isHtmlTarget(path)) handleOpenHtml(path)
      else handleSelect(path)
    },
    [handleSelect, handleOpenBoard, handleOpenSheet, handleOpenHtml, htmlEnabled],
  )

  // Back and Forward move the cursor and open the page or board it then marks;
  // they
  // never add an entry (add-history-navigation, D2). Both are stable across
  // keystrokes - they depend on the trail and the select handler, and neither
  // changes while typing - which keeps the memoized Sidebar memoized.
  const handleBack = useCallback(() => {
    const next = stepTrail(trail, -1)
    if (next === trail) return
    const path = trailPath(next)
    if (path === null) return
    stepped.current = true
    setStepPlace({ path, top: placeOf(places.current, path) ?? 0 })
    setTrail(next)
    handleOpenPath(path)
  }, [trail, handleOpenPath])

  const handleForward = useCallback(() => {
    const next = stepTrail(trail, 1)
    if (next === trail) return
    const path = trailPath(next)
    if (path === null) return
    stepped.current = true
    setStepPlace({ path, top: placeOf(places.current, path) ?? 0 })
    setTrail(next)
    handleOpenPath(path)
  }, [trail, handleOpenPath])

  // The pane reports the offset it is left at as it scrolls (restore-the-place-
  // you-left, D2). Stable identity, so the pane holds it in a ref and the
  // sidebar's memoization is untouched, and it writes into the ref alone: a
  // scroll renders nothing.
  const handlePlace = useCallback((path: string, top: number) => {
    rememberPlace(places.current, path, top)
  }, [])

  // Today (move-nav-controls-to-the-sidebar): the current day's journal is just
  // another page to open, so it goes through handleSelect and inherits the
  // trail recording, the draft baseline, and the blank-page-on-first-save
  // rule. The day is read at activation, not at mount, so a session left open
  // across midnight goes to the new day. The sidebar's navigation row owns the
  // control and the calendar it re-anchors, so App bumps the tick they share.
  const handleToday = useCallback(() => {
    setTodayTick((t) => t + 1)
    handleSelect(`journals/${localDayString(new Date())}.md`)
  }, [handleSelect])

  // Opening a reference badge (add-reference-badges): resolve the name through
  // the shared resolver (date-references-resolve-to-journals) — a date names
  // the journal day, every other name the existing page, else a blank page
  // under `pages/` that materializes on first save — skip a link back to the
  // open page, and route through handleSelect. Resolution stays here, never in
  // the editor (ADR-0010).
  const handleOpenReference = (target: string, kind: ReferenceKind) => {
    if (kind === 'board') {
      handleOpenBoardName(target)
      return
    }
    if (!graph) return
    const path = resolveReferencePath(target, graph.byName)
    if (path === activePath) return
    handleSelect(path)
  }

  // Activating an asset (vault-assets): open the file and change nothing else —
  // no navigation, no draft, no trail entry, no search state. Stable identity
  // (it reads only the active folder) so the memoized Sidebar and MetaPanel skip
  // re-rendering while typing.
  const handleOpenAsset = useCallback(
    (path: string) => {
      // Another open supersedes a pending spreadsheet or HTML read.
      pendingSheet.current = null
      pendingHtml.current = null
      // The extension decides the view (add-whiteboards): a `.excalidraw` file
      // opens in the board editor wherever the row came from - a board row, a
      // path link in References, the Assets band, or a search result.
      if (isBoardTarget(path)) {
        handleOpenBoard(path)
        return
      }
      // The spreadsheet view (open-spreadsheets-in-app): `.xlsx`/`.xls` opens
      // in the main pane; an HTML file opens in the HTML view while its gate is
      // on; every other file keeps the window/download behavior.
      if (isSheetTarget(path)) {
        handleOpenSheet(path)
        return
      }
      if (htmlEnabled && isHtmlTarget(path)) {
        handleOpenHtml(path)
        return
      }
      const store = storage
      if (!store) return
      void openVaultPath(path, (assetPath) => store.readBinary(assetPath))
    },
    [storage, handleOpenBoard, handleOpenSheet, handleOpenHtml, htmlEnabled],
  )

  // The HTML gate turned off (open-html-files-in-app): cancel any pending read,
  // close an open HTML file back to the home rule, and drop HTML paths from the
  // trail so Back/Forward never try to reopen a hidden view.
  useEffect(() => {
    if (htmlEnabled) return
    pendingHtml.current = null
    // oxlint-disable-next-line react/set-state-in-effect
    setHtmlFile(null)
    if (mode === 'html') {
      // oxlint-disable-next-line react/set-state-in-effect
      resetOpenPage()
    }
    // oxlint-disable-next-line react/set-state-in-effect
    setTrail((prev) => withoutHtmlTrail(prev))
  }, [htmlEnabled, mode, resetOpenPage])

  // Every landed run updates the pane's source; a run with no matches leaves
  // nothing to browse, so the results mode closes back to the open page and
  // the dropdown shows its empty state (search-results-view spec).
  const handleQueryResult = (query: string, results: SearchResult[]) => {
    setSearchQuery(query)
    setSearchResults(results)
    if (mode === 'results' && results.length === 0) setMode('page')
  }

  const handleOpenResults = (query: string) => {
    setSearchQuery(query)
    setMode('results')
  }

  // Applying a key combination from the reference (apply-shortcuts-on-click,
  // design D2/D8): an editor row asks the editor to replay the chord at its own
  // key surface, an app row dispatches on the document, where the app's own key
  // listeners already live. One mechanism, two targets, no command table.
  // Stable identity (it reads only refs) so the memoized reference does not
  // re-render on an ordinary edit.
  const applyShortcut = useCallback((chord: string, target: 'editor' | 'app') => {
    if (target === 'editor') {
      editorRef.current?.applyChord(chord)
      return
    }
    document.dispatchEvent(new KeyboardEvent('keydown', chordToKeyEventInit(chord)))
  }, [])

  // A folder switch resets the open page: the previously open page belongs
  // to the old folder and must never surface in the new one (journal-home,
  // spec: ui-shell folder-rail). The rail handler clears it synchronously;
  // addFolder resolves asynchronously (openNewFolder), so the reset also keys
  // on folder identity — every switch arrives here with no stale page, letting
  // the auto-open effect below land on the new folder's today journal once
  // its graph is ready. Re-activating the same folder keeps the page.
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    resetOpenPage()
    // The trail belongs to one folder (add-page-history): a page from the
    // previous vault must never be reachable by Back or Forward, so it clears
    // here with the open page, the last-known page, and search.
    // oxlint-disable-next-line react/set-state-in-effect
    setTrail(EMPTY_TRAIL)
    // The places belong to the pages of one folder too, so they go with the
    // trail they were kept for (restore-the-place-you-left, D3), as does the
    // place a pending step would have restored.
    places.current.clear()
    // oxlint-disable-next-line react/set-state-in-effect
    setStepPlace(null)
    // The shown compact view belongs to the item and folder it was chosen
    // against, so a folder switch, a folder add, or going home drops it and the
    // landing rule decides again (make-the-app-usable-on-a-phone). Back and
    // Forward never set it, so a shelf view opened for one folder cannot
    // survive into the next.
    // oxlint-disable-next-line react/set-state-in-effect
    setChosenView(null)
  }, [activeFolder?.id, resetOpenPage, setChosenView])

  // The journal is the home (journal-home, spec: static-navigation today-
  // journal load): whenever a folder's graph is ready and no page is open —
  // app boot, a folder switch, or adding a folder — open that folder's today
  // journal note. Waiting for the graph keeps the seed correct: an existing
  // today file is never masked by an empty draft (design D1). Re-activating
  // the already-active folder keeps activePath non-null, so the open page is
  // preserved. A day with no file stays unmaterialized: the draft seeds from
  // '' and the unmaterialized page renders it, materializing on first save like a
  // calendar day.
  useEffect(() => {
    if (graph === null || activePath !== null) return
    // The demo lands on its guide (design D3); every real vault opens today.
    const home = demoActive ? DEMO_WELCOME_PATH : `journals/${localDayString(new Date())}.md`
    // oxlint-disable-next-line react/set-state-in-effect
    setActivePath(home)
    drafts.open(home, graph.pages.get(home)?.content ?? '')
    setDraftVersion((v) => v + 1)
  }, [graph, activePath, demoActive, drafts])

  // Record every page the app opens (add-page-history, design D3). Keyed on
  // the open page, so the sidebar, the calendar, the links pane, the search
  // surfaces, reference badges, and the journal the app opens by itself are all
  // covered by one hook. Runs once per navigation, never per keystroke; the
  // append is O(cap) over cap <= 20 entries. A Back or Forward step is not a
  // navigation and must not append (add-history-navigation, D2): the handler
  // that moved the cursor set `stepped`, which is consumed here instead.
  useEffect(() => {
    if (activePath === null) return
    if (stepped.current) {
      stepped.current = false
      // The pane this step mounted has already read the place (children commit
      // before the parent's effects), so forgetting it here cannot lose the
      // restore and keeps it from leaking into a later open of the same path.
      // oxlint-disable-next-line react/set-state-in-effect
      setStepPlace(null)
      return
    }
    // oxlint-disable-next-line react/set-state-in-effect
    setTrail((prev) => appendTrail(prev, activePath))
  }, [activePath])

  // A place is only worth keeping while the trail can step back to it, so the
  // memory follows the trail's own cap instead of a second one of its own
  // (restore-the-place-you-left, D3). O(cap) per navigation, never per scroll.
  useEffect(() => {
    prunePlaces(places.current, trail)
  }, [trail])

  // The page to show: fresh from the active graph, else the last-known
  // content for that path, else nothing. The ref read is the
  // usePrevious-style fallback: it only matters on renders already caused
  // by a graph/selection change, so it never needs to trigger one itself.
  // oxlint-disable-next-line react/refs
  const displayed =
    // oxlint-disable-next-line react/refs
    activePath === null ? null : (graph?.pages.get(activePath) ?? lastKnown.current ?? null)

  // Remember what we rendered so the vanish case can fall back to it.
  useEffect(() => {
    if (displayed) lastKnown.current = displayed
  }, [displayed])

  // The open page's draft, if this session has one for it.
  const openDraft = activePath === null ? undefined : drafts.get(activePath)

  // Unmaterialized page (links-pane, D2): a path deliberately opened this
  // session that the index does not list. It is synthesized from the draft, so
  // the pane has a page to show, and its `content` is the text the folder was
  // last known to hold for it: '' when no file is there (a new page, seeded
  // clean from nothing, which materializes on its first save), and the text an
  // untraced read found when a file appeared after the last scan (see the
  // blank-page read below). The page disappears the moment its first save
  // lands: `upsertPage` creates the file and the graph gains the page, so
  // `displayed` resolves to the real page above. No separate pending-set
  // bookkeeping to leak.
  const unmaterialized: IndexPage | null =
    activePath !== null &&
    !isBoardTarget(activePath) &&
    graph !== null &&
    !graph.pages.has(activePath) &&
    openDraft !== undefined
      ? {
          path: activePath,
          title: stem(activePath),
          kind: kindOf(activePath),
          content: openDraft.saved,
          links: [],
          assets: [],
          boards: [],
          lastModified: 0,
        }
      : null
  const page = displayed ?? unmaterialized

  // The open journal day's date (add-reminders), or null when the open page is
  // not a journal day. It is the day a reminder anchors on and the day whose due
  // rules materialize.
  const journalDay = page && page.kind === 'journal' ? journalDate(page.path) : null

  // Whether either trail control has anywhere to step (add-history-navigation).
  // Read here as well as by the status bar, so the reference's history rows
  // disable exactly when the controls do (add-history-keyboard-shortcuts).
  const canBack = canStep(trail, -1)
  const canForward = canStep(trail, 1)

  // Which surfaces the reference's rows can act on (design D5): editor rows need
  // a mounted editor — no page open also covers the brand empty state, the
  // results view, and indexing, where the graph is null and no adapter exists —
  // and the search row needs the vault that enables search itself.
  /* oxlint-disable react/refs */
  const canEdit = mode === 'page' && page !== null
  const canSearch = graph !== null
  // One identity for the reference's availability, so the memoized list
  // re-renders only when a surface's availability actually changes — never per
  // keystroke (AGENTS.md: the keystroke budget).
  const canApply = useMemo(
    () => ({ editor: canEdit, app: canSearch, back: canBack, forward: canForward }),
    [canEdit, canSearch, canBack, canForward],
  )
  /* oxlint-enable react/refs */

  const handleEdit = (markdown: string) => {
    if (activePath === null) return
    // One trace line per dirty burst (add-session-trace-logs, design D8): the
    // transition into `dirty` is the first keystroke of a burst, and the status
    // read is one map lookup the keystroke path already pays for.
    const wasDirty = drafts.get(activePath)?.status === 'dirty'
    const status = drafts.edit(activePath, markdown)
    if (status === 'dirty') {
      if (!wasDirty) session?.event('info', 'edit', { path: activePath, bytes: markdown.length })
      schedulePage(activePath, markdown)
    }
    setDraftVersion((v) => v + 1)
  }

  // The presentation deck's flow (add-presentations, design D2/D3) lives in
  // `usePresentation`: the deck derived once from the live editor document, the
  // pending present across a navigation, and the close that flips it away. App
  // hands it the select handler and the live document's blocks; unsaved draft
  // edits present and no vault file is read.
  const readStaticBlocks = useCallback(() => editorRef.current?.staticBlocks() ?? [], [])
  const {
    slides,
    present: handlePresent,
    editorReady,
    close: closeDeck,
  } = usePresentation({
    activePath,
    activePathRef,
    select: handleSelect,
    staticBlocks: readStaticBlocks,
  })

  // Materialize the day's due reminders (add-reminders, design D3): each
  // due rule whose page the note does not reference appends one line, so the
  // day holds its occurrence and the normal save persists it. "Due" is a
  // matching rule plus a missed one-off carried into today
  // (carry-and-retire-a-once-reminder): a `once` rule whose day passed while
  // the note never got its line still lands. It runs at mount, so it touches
  // only the day being opened, and it is idempotent because a written line
  // makes the day reference the page. The line is an unchecked task item
  // (materialize-a-reminder-as-a-task-item): the checkbox is the control that
  // records the reminder as done, and ticking it is an ordinary edit the
  // badge's done scan already reads.
  const materializeDueReminders = useCallback(() => {
    if (graph && journalDay !== null) {
      const draft = drafts.get(journalDayPath(journalDay))?.content
      for (const rule of unreferencedRules(graph, reminders, journalDay, today, draft)) {
        editorRef.current?.appendMarkdown(`- [ ] ${referenceToken(rule.target, 'word')}`)
      }
    }
  }, [graph, reminders, journalDay, today, drafts])

  // The target page's editor has mounted and applied its content: the deck
  // flow consumes the mount (derive the pending page's deck, once), and the
  // day's due reminders materialize beside it. One callback for the pane, two
  // jobs each owned by its own unit.
  const handleEditorReady = useCallback(() => {
    editorReady()
    materializeDueReminders()
  }, [editorReady, materializeDueReminders])

  // Favorite a page from its row's context menu (add-row-context-menu). This is
  // the pin store the status-bar star used, now keyed by the row's own path.
  const handleFavorite = useCallback(
    (path: string) => {
      void togglePin(path)
    },
    [togglePin],
  )

  // Folding belongs to the wide composition: the compact shell has no strips, so
  // a fold left over from a wider window does not apply there.
  const leftFolded = leftCollapsed && !compact
  const rightFolded = rightCollapsed && !compact

  // History chords (add-history-keyboard-shortcuts, design D1/D2): Mod+[ and
  // Mod+] step the trail wherever focus is, exactly as the sidebar's Back and
  // Forward controls do. The listener runs in the capture phase, so it claims
  // the chord before CodeMirror's own binding for it (list indent and outdent)
  // can act; Tab and Shift+Tab remain the indent chords. It is registered only
  // while a vault is open - the landing screen has no history to browse, so its
  // chords stay with the browser - and it re-registers on a navigation, never on
  // a keystroke. It reads the event and the trail alone: no vault data, no
  // allocation, no render.
  useEffect(() => {
    if (activeFolder === undefined) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
      const step = event.key === '[' ? -1 : event.key === ']' ? 1 : 0
      if (step === 0) return
      // The chord is the app's: never let it reach the editor or the browser.
      event.preventDefault()
      event.stopPropagation()
      if (step === -1) handleBack()
      else handleForward()
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [activeFolder, handleBack, handleForward])

  // Escape dismisses the located frames (dismiss-located-block-frames): the
  // frames are search residue, and Escape is how search surfaces are dismissed.
  // It is the lowest claim on the key, so every surface that already uses it
  // keeps it: the handler yields to an event another surface prevented, and to
  // each surface App owns. A cleared slot is null, so the page is no longer
  // remembered as framed and returning to it shows nothing until the next
  // locate. Reads state only; nothing here runs on a keystroke.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (searchOpen || tourOpen || slides !== null || mode === 'results') return
      setMatchHighlight(null)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [searchOpen, tourOpen, slides, mode])

  // A board's element change (add-whiteboards, design D7): schedule the scene
  // for the debounced board writer.
  const handleBoardEdit = (scene: string) => {
    if (activePath === null) return
    scheduleBoard(activePath, scene)
  }

  // Uncaught errors are the one class of event nothing else in the app can see
  // (add-session-trace-logs): record them while a session exists, and only
  // then, so the shipped build registers no listener that writes.
  useEffect(() => {
    if (!session) return
    const onError = (event: ErrorEvent) => {
      session.event('error', 'error', {
        message: event.message,
        source: event.filename,
        line: event.lineno,
      })
    }
    const onRejection = (event: PromiseRejectionEvent) => {
      session.event('error', 'rejection', { reason: describeError(event.reason) })
    }
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    return () => {
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
    }
  }, [session])

  // The open page's draft feeds the editor's initial content (existing draft
  // wins). `page` is `displayed ?? unmaterialized` (set above): a real graph
  // page, a vanished page's last-known content, or a page the index does not
  // list, synthesized from its draft. The seed is normalized to end with one
  // empty line (add-trailing-empty-line) so the editor shows it when a file that
  // lacks one opens; the file is not written until the user edits.
  const saveState = openDraft?.status ?? 'clean'
  // A page with no file yet is "new": its save indicator reads as creating it.
  const newPage = unmaterialized !== null && openDraft?.saved === ''

  // An edit made outside the app (fix: an edit made outside the app is not
  // overwritten). A refresh reads the folder again and the index gains the new
  // text, but the pane was seeded once and would keep the old text — and its
  // draft would record that old text as saved, so the next keystroke would write
  // it back over the newer file. When the open page has nothing unsaved, the
  // folder's text is the text to show: the draft is re-seeded from it and
  // `seedVersion` remounts the pane on the new seed. A draft with unsaved edits
  // is the reader's and is left alone, so their own text still wins.
  const diskContent = activePath === null ? undefined : graph?.pages.get(activePath)?.content
  const [seedVersion, setSeedVersion] = useState(0)
  // The elsewhere-edit signal (warn-a-dirty-page-changed-elsewhere): the
  // refresh found the file changed under the open page's unsaved edits. Derived,
  // never stored - the memo's inputs are identity-stable while the user types,
  // so a keystroke never runs the compare (AGENTS.md: the keystroke budget);
  // it runs when a scan publishes or a save lands, which is when the fact can
  // change, and `samePageText` answers without copying the document.
  const openSaved = openDraft?.saved
  const pageConflict = useMemo(
    () =>
      saveState === 'dirty' &&
      diskContent !== undefined &&
      openSaved !== undefined &&
      !samePageText(openSaved, diskContent),
    [saveState, openSaved, diskContent],
  )
  // Taking the file's text is the re-seed a clean draft already gets
  // (fix: an edit made outside the app is not overwritten): the draft is
  // replaced with what the folder holds and the pane remounts on it.
  const takeDiskVersion = useCallback(() => {
    if (activePath === null || diskContent === undefined) return
    drafts.reseed(activePath, diskContent)
    setDraftVersion((v) => v + 1)
    setSeedVersion((v) => v + 1)
  }, [activePath, diskContent, drafts])

  // Reloading the open page from the folder
  // (reload-the-open-page-from-disk): one file read through the folder's own
  // storage, folded into the index so its references follow, and the pane
  // remounted on it. The read is the whole cost of the press - nothing here
  // runs on a keystroke - and nothing is written: the file is the text that
  // wins.
  const [pendingReload, setPendingReload] = useState<string | null>(null)
  // The failure is derived, never timed (design D6): the path it happened on and
  // the draft version at that moment. Every page change, edit, and save moves
  // that version, so the report clears without an effect, a timer, or a store.
  const [reloadFailure, setReloadFailure] = useState<{ path: string; version: number } | null>(null)
  // Read by the callbacks that resolve after an await: a read that lands after
  // another page opened reseeds nothing and reports nothing.
  const draftVersionRef = useRef(draftVersion)
  /* oxlint-disable-next-line react/refs */
  draftVersionRef.current = draftVersion

  const reloadFromDisk = useCallback(
    async (path: string) => {
      const reader = rawStorage
      if (!reader) return
      try {
        const text = await reader.read(path)
        if (activePathRef.current !== path) return
        // The file's text is the page's own now: the draft is clean from it, so
        // a pending debounced write is dropped by its compare-skip instead of
        // carrying the discarded edits over the file. The cancel makes that
        // true even for a flush that fires mid-read (design D4).
        cancelPage(path)
        drafts.reseed(path, text)
        setDraftVersion((v) => v + 1)
        setSeedVersion((v) => v + 1)
        setReloadFailure(null)
        // The index takes the same text, so the page's references, backlinks,
        // and Contents follow. Not awaited: the pane is already on the text.
        void reloadPage(path, text)
      } catch {
        // The page keeps its own text and its draft (design D6): a read that
        // failed changed nothing.
        if (activePathRef.current !== path) return
        setReloadFailure({ path, version: draftVersionRef.current })
      }
    },
    [rawStorage, drafts, reloadPage, cancelPage],
  )

  // The press (design D4): a page with unsaved edits asks before they go, a page
  // with nothing unsaved takes the file at once. `saving` is not unsaved: the
  // write in flight already carries the text the file has.
  const handleReload = useCallback(() => {
    const path = activePathRef.current
    if (path === null) return
    const draft = drafts.get(path)
    if (draft !== undefined && draft.status !== 'clean' && draft.status !== 'saving') {
      setPendingReload(path)
      return
    }
    void reloadFromDisk(path)
  }, [drafts, reloadFromDisk])

  const confirmReload = useCallback(() => {
    const path = pendingReload
    setPendingReload(null)
    if (path !== null) void reloadFromDisk(path)
  }, [pendingReload, reloadFromDisk])

  const reloadFailed =
    reloadFailure !== null &&
    reloadFailure.path === activePath &&
    reloadFailure.version === draftVersion
  // Offered only for an open page the folder holds a file for: the index lists
  // it as a page (a board and an asset are not pages), and the results view, the
  // board view, the no-folder state, and a page with no file yet have nothing to
  // re-read.
  const canReload = mode === 'page' && activePath !== null && graph?.pages.has(activePath) === true
  // The pane's identity: which page, and which seed. Changing either remounts
  // the editor with the seed it is handed, and nothing else does.
  const paneKey = `${page?.path ?? ''}#${seedVersion}`
  // The offset this pane opens at (restore-the-place-you-left, D4): the place a
  // step landed on, and only for the path that step named. Undefined for every
  // other open, which is what keeps a fresh navigation at the top, and cleared
  // once the step's open is recorded, so it cannot leak into a later one.
  const initialScroll =
    stepPlace !== null && stepPlace.path === page?.path ? stepPlace.top : undefined
  // Read once per pane, not per keystroke (AGENTS.md: the keystroke budget). The
  // pane takes its content at mount and never re-reads it, so this keys on the
  // pane's identity and reads the draft through the store rather than through
  // the live text, which would make it copy and scan the whole document on every
  // key.
  const initialContent = useMemo(
    () => {
      const draft = activePath === null ? undefined : drafts.get(activePath)
      return withTrailingBlankLine(draft?.content ?? page?.content ?? '')
    },
    // Not the draft's text (that is every keystroke), and not the index's copy of
    // the page (the pane keeps its own text then - see the re-seed effect).
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [paneKey],
  )
  useEffect(() => {
    if (activePath === null || diskContent === undefined) return
    const draft = drafts.get(activePath)
    if (!draft || draft.status !== 'clean') return
    // The folder holds the text this session wrote: nothing changed outside the
    // app, and remounting here would cost the reader their caret for nothing.
    if (withTrailingBlankLine(draft.saved) === withTrailingBlankLine(diskContent)) return
    drafts.reseed(activePath, diskContent)
    // oxlint-disable react/set-state-in-effect
    setDraftVersion((v) => v + 1)
    setSeedVersion((v) => v + 1)
    // oxlint-enable react/set-state-in-effect
  }, [activePath, diskContent, drafts])

  // A blank page is the index's word that the path holds no file, and the index
  // is a picture of the folder from the last scan: an open, focused tab never
  // scans again, so a file another tool created since then is invisible here and
  // the reader's first keystroke would write over content the app never read
  // (fix: a page that exists on disk is not written over). One untraced read per
  // opened blank page settles it — untraced because a page that has no file is
  // the ordinary case, not a failure worth a line in the session log. A file
  // with text becomes the page's text; a path that really holds nothing keeps
  // its blank page, and its first save creates the file as before.
  const blankPath = unmaterialized?.path ?? null
  const blankChecked = useRef<string | null>(null)
  useEffect(() => {
    if (blankPath === null) {
      blankChecked.current = null
      return
    }
    if (blankChecked.current === blankPath) return
    blankChecked.current = blankPath
    const reader = rawStorage
    if (!reader) return
    void reader.read(blankPath).then(
      (text) => {
        // Another page is open by the time the answer lands: this text is not
        // that page's to show.
        if (activePathRef.current !== blankPath || text === '') return
        const draft = drafts.get(blankPath)
        // The reader has typed: their text is the text to keep, exactly as for
        // a draft with unsaved edits when the page changes outside the app.
        if (!draft || draft.status !== 'clean') return
        drafts.reseed(blankPath, text)
        setDraftVersion((v) => v + 1)
        setSeedVersion((v) => v + 1)
      },
      () => {
        // No file: the blank page is the folder's answer, not a failure.
      },
    )
  }, [blankPath, drafts, rawStorage])

  // The open page's reminder target (add-reminders, design D2): the calendar day
  // menu acts on the open page, and whether it already has a rule decides the
  // menu's Remove item. Read from `activePath`/`graph`, not the last-known page
  // ref, so it is stable for a page that has no file yet. A journal day is not a
  // target (a day is where a reminder lands, not what it is about), so the menu
  // offers nothing while one is open; null also covers a board and no open item.
  const reminderTarget =
    mode === 'page' && activePath !== null && kindOf(activePath) === 'page'
      ? (graph?.pages.get(activePath)?.title ?? stem(activePath))
      : null
  // The open page's rule, if it has one (confirm-replacing-a-reminder): a page has
  // one reminder, so a second choice would delete the first and has to be
  // confirmed before it is written.
  const openPageRule =
    reminderTarget === null
      ? undefined
      : reminders.find((r) => r.target.toLowerCase() === reminderTarget.toLowerCase())
  // A day-menu choice waiting for that confirmation.
  const [pendingReminder, setPendingReminder] = useState<{
    anchor: string
    recurrence: Recurrence
  } | null>(null)
  // The pages that hold a rule, by lowercased name
  // (remove-reminder-from-the-page-row): the sidebar's row menu reads this to
  // offer its removal item, now named with the schedule it deletes
  // (name-the-schedule-in-remove-reminder). Memoized on the rules' own identity,
  // so a row menu answers with one map lookup and no scan, and a keystroke
  // rebuilds nothing.
  const reminderRules = useMemo(
    () =>
      new Map(
        reminders.map((rule) => [
          rule.target.toLowerCase(),
          { recurrence: rule.recurrence, anchor: rule.anchor },
        ]),
      ),
    [reminders],
  )

  // The record a one-off's occurrence leaves anywhere else in the vault
  // (carry-and-retire-a-once-reminder, design D2), read off the index's
  // backlinks. Memoized on the graph, so the badge's own memo keys on one stable
  // identity and a keystroke rebuilds nothing.
  const recordedInVault = useMemo(
    () => (graph === null ? NOT_RECORDED : recordedElsewhere(graph)),
    [graph],
  )

  // The badge counts the open day's due rules (design D4), written or not, less
  // the ones the day's note records as done
  // (hide-a-ticked-reminder-from-the-badge). A due rule is a matching one plus a
  // missed one-off carried into today (carry-and-retire-a-once-reminder). It
  // reads the index's copy of the note, so the scan runs when that page's
  // identity changes (a save or a fresh read), never on a keystroke — and the
  // count therefore lands with the save rather than with the tick (design D3).
  const openDayNote = journalDay === null ? undefined : graph?.pages.get(journalDayPath(journalDay))
  const openDayReminders = useMemo(() => {
    if (journalDay === null) return 0
    const done = openDayNote ? doneTargets(openDayNote.content) : new Set<string>()
    return dueRules(reminders, journalDay, today, recordedInVault).filter(
      (rule) => !done.has(rule.target.toLowerCase()),
    ).length
  }, [reminders, journalDay, today, openDayNote, recordedInVault])
  useEffect(() => {
    syncAppBadge(openDayReminders)
  }, [openDayReminders])

  // Retire a ticked one-off (carry-and-retire-a-once-reminder, design D3): a
  // `once` rule whose day has come and whose page the open note records as done
  // has fired and been acted on, so the rule goes and its page row stops
  // claiming a reminder that can never fire again. The line, the page, and its
  // backlinks stay — the same record a removed rule leaves (ADR-0032). The scan
  // is the badge's own, on the same memoized input, so nothing runs per
  // keystroke and an ordinary day writes nothing.
  useEffect(() => {
    if (journalDay === null || openDayNote === undefined) return
    const done = doneTargets(openDayNote.content)
    const spent = reminders.filter(
      (rule) =>
        rule.recurrence === 'once' &&
        rule.anchor <= journalDay &&
        done.has(rule.target.toLowerCase()),
    )
    if (spent.length === 0) return
    const gone = new Set(spent)
    void saveReminders(reminders.filter((rule) => !gone.has(rule)))
  }, [journalDay, openDayNote, reminders, saveReminders])

  // Write the open page's one reminder, anchored on the clicked day (design D2).
  // A page has one rule, so a second write replaces the first; the request below
  // makes the user confirm that before this runs.
  const writeReminder = useCallback(
    (date: string, recurrence: Recurrence) => {
      if (reminderTarget === null || !isReferenceable(reminderTarget)) return
      const rule: ReminderRule = { recurrence, anchor: date, target: reminderTarget }
      const next = [
        ...reminders.filter((r) => r.target.toLowerCase() !== reminderTarget.toLowerCase()),
        rule,
      ]
      void saveReminders(next)
    },
    [reminderTarget, reminders, saveReminders],
  )

  // A day-menu choice (confirm-replacing-a-reminder): ask before it deletes a rule
  // the page already has, and write straight through when there is none.
  const handleRemind = useCallback(
    (date: string, recurrence: Recurrence) => {
      if (reminderTarget === null || !isReferenceable(reminderTarget)) return
      if (openPageRule !== undefined) {
        setPendingReminder({ anchor: date, recurrence })
        return
      }
      writeReminder(date, recurrence)
    },
    [reminderTarget, openPageRule, writeReminder],
  )

  const confirmReminderReplace = useCallback(() => {
    if (pendingReminder !== null) {
      writeReminder(pendingReminder.anchor, pendingReminder.recurrence)
    }
    setPendingReminder(null)
  }, [pendingReminder, writeReminder])

  // Remove one page's rule (design D10): the page and any written lines stay.
  // The page's own row menu is the only route (confirm-replacing-a-reminder).
  const removeReminderFor = useCallback(
    (target: string) => {
      const name = target.toLowerCase()
      void saveReminders(reminders.filter((r) => r.target.toLowerCase() !== name))
    },
    [reminders, saveReminders],
  )

  // Remove the rule of the page a row belongs to, whether or not it is open
  // (remove-reminder-from-the-page-row). The row's title resolves the same way
  // the open page's target does, so a page whose file does not exist yet is
  // resolved identically.
  const handleRemoveReminderFor = useCallback(
    (path: string) => {
      removeReminderFor(graph?.pages.get(path)?.title ?? stem(path))
    },
    [graph, removeReminderFor],
  )

  // Resolve the open page's place in the link graph (links-pane): backlinks
  // come from the folded reverse index; forwardlinks resolve each reference
  // target to a page, or stay unmaterialized when no page exists yet.
  // Memoized on graph/page identity: a keystroke bumps the draft version and
  // re-renders, but the graph does not change until a save lands, so typing
  // must not re-walk the link graph (vault-proportional work stays off the
  // typing path).
  const backlinkRows = useMemo<LinkRow[]>(
    () => (graph && page ? pageBacklinks(graph, page) : []),
    [graph, page],
  )
  // The pages that reference the open board (add-whiteboards: Referenced by),
  // built from the index's reverse map. Same row shape as the page rows above,
  // and recomputed only when the graph or the open board changes.
  const boardReferrerRows = useMemo<LinkRow[]>(
    () =>
      graph && activePath !== null && mode === 'board'
        ? pagesReferencingBoard(graph, activePath)
        : [],
    [graph, activePath, mode],
  )

  // Forwardlinks (merge-forwardlinks-groups): the page references the open page
  // makes (document order), then the files it points at — assets then boards.
  // One list now, badged by kind; the order is unchanged from the two former
  // groups. Memoized on [graph, page]: a keystroke bumps the draft version and
  // re-renders, but the graph does not change until a save lands, so typing must
  // not re-walk the link graph (vault-proportional work stays off the typing
  // path).
  const forwardlinkRows = useMemo<LinkRow[]>(
    () => (graph && page ? pageForwardlinks(graph, page) : []),
    [graph, page],
  )
  // The open page's headings for the Contents section (add-page-contents),
  // derived from the page's saved content and keyed on the content string, so
  // it rebuilds after auto-save and never on a keystroke.
  /* oxlint-disable-next-line react/refs */
  const contentsRows = useMemo(() => deriveContents(page?.content ?? ''), [page?.content])

  // The vault's assets, path-ordered (vault-assets): App hands the index's own
  // array through, so the memoized sidebar sees a new one only on a scan.
  const assets = graph ? graph.assets : EMPTY_ASSETS

  // The vault's boards, path-ordered (add-whiteboards): the index's own array,
  // so the memoized sidebar sees a new one only on a scan.
  const boards = graph ? graph.boards : EMPTY_BOARDS

  // Ordered pages for the sidebar (add-pinned-pages, design D5): pinned
  // first in pin order, then the rest by last-modified descending — the
  // pages array was previously order-unspecified (alphabetical by accident).
  // Memoized on graph/pins identity: the sort is vault-sized and must not run
  // on every keystroke.
  const pages = useMemo(() => (graph ? orderedPageRows(graph, pins) : []), [graph, pins])
  const journalEntries = useMemo(() => (graph ? journalRows(graph) : []), [graph])

  // The Links list (merge-link-sections): the open page's incoming pages, then
  // its outgoing pages and files, as one memoized array. The two source arrays
  // are already memoized, so combining them stays off the keystroke path.
  const linkRows = useMemo(
    () => (mode === 'page' ? [...backlinkRows, ...forwardlinkRows] : []),
    [mode, backlinkRows, forwardlinkRows],
  )

  // The sidebar's single listing (merge-sidebar-sections): pages lead (pinned
  // then recency, from the ordered `pages`), then boards, then assets — each
  // labelled by kind. Memoized on its inputs' identity so the memoized Sidebar
  // bails on every keystroke (App.test: the sidebar memo), and so the
  // vault-sized ordering never runs per keystroke.
  const sidebarRows = useMemo<SidebarRow[]>(
    () => sidebarListing(pages, boards, assets, pins),
    [pages, boards, assets, pins],
  )

  // The status bar offers the reveal (reveal-open-page-in-files) for any open
  // page: a board's and an asset's breadcrumb stay inert text, and a journal
  // day's locates the day in the calendar instead
  // (focus-the-journal-day-in-the-calendar). Memoized on the path's kind, so it
  // costs nothing per keystroke.
  const canRevealPage = useMemo(
    () => mode === 'page' && activePath !== null && kindOf(activePath) === 'page',
    [mode, activePath],
  )
  // Whether that page already has a Files row. A page opened from a reference to
  // a missing name starts with no file and no row, so revealing it has to create
  // the page first (reveal-a-page-that-has-no-file); a page with a file writes
  // nothing. Memoized on the rows' identity.
  const openPageRow = useMemo(
    () => sidebarRows.find((row) => row.kind === 'page' && row.path === activePath),
    [sidebarRows, activePath],
  )
  const hasPageRow = openPageRow !== undefined

  // Reveal the open page's row in the Files listing (reveal-open-page-in-files,
  // ui-shell spec, reveal-a-page-that-has-no-file), or locate the open journal
  // day in its calendar (focus-the-journal-day-in-the-calendar). The status bar
  // offers both; the sidebar performs them. A folded left pane is display: none,
  // so nothing inside it can take focus: unfold first, then reveal or locate
  // after the commit that expanded it. A page with no file has no row, so the
  // reveal creates it first — the one write a page with a file never sees. On
  // the compact shell the listing and the calendar are a view of their own
  // rather than a folded pane, and the same two-step applies to it.
  const sidebarRef = useRef<SidebarHandle | null>(null)
  const pendingLocate = useRef<null | { kind: 'page' } | { kind: 'day'; date: string }>(null)

  const handleRevealPage = useCallback(() => {
    if (activePath === null) return
    pendingLocate.current = { kind: 'page' }
    // A page with no file has no row to reveal: write it the way its first save
    // would, with what the editor shows (empty for a page just opened from a
    // reference), and let the effect below reveal the row the write creates.
    if (!hasPageRow) {
      void savePage(activePath, withTrailingBlankLine(openDraft?.content ?? page?.content ?? ''))
    }
    // The compact shell keeps the listing in a view of its own (design D6):
    // show that view first, then reveal after the commit that made the row
    // focusable — the same two-step a folded pane needs, for the same reason.
    if (compact && compactView !== 'nav') {
      showCompactView('nav')
      return
    }
    if (!compact && leftCollapsed) {
      setLeftCollapsed(false)
      return
    }
    if (hasPageRow) {
      pendingLocate.current = null
      sidebarRef.current?.revealActive()
    }
  }, [
    activePath,
    compact,
    compactView,
    hasPageRow,
    leftCollapsed,
    openDraft,
    page,
    savePage,
    showCompactView,
  ])

  // Locate the open journal day in the Journal calendar
  // (focus-the-journal-day-in-the-calendar). Same two-step as the page reveal,
  // and nothing to write: the day's cell is in the grid the vault already
  // indexed, or nowhere when the index is still building, which the request
  // waits out.
  const handleLocateDay = useCallback(() => {
    if (journalDay === null) return
    pendingLocate.current = { kind: 'day', date: journalDay }
    if (compact && compactView !== 'nav') {
      showCompactView('nav')
      return
    }
    if (!compact && leftCollapsed) {
      setLeftCollapsed(false)
      return
    }
    pendingLocate.current = null
    sidebarRef.current?.locateDay(journalDay)
  }, [compact, compactView, journalDay, leftCollapsed, showCompactView])

  useEffect(() => {
    const pending = pendingLocate.current
    if (!pending) return
    if (!compact && leftCollapsed) return
    if (compact && compactView !== 'nav') return
    // A page's row may be the one the reveal itself just created.
    if (pending.kind === 'page' && !hasPageRow) return
    pendingLocate.current = null
    if (pending.kind === 'page') sidebarRef.current?.revealActive()
    else sidebarRef.current?.locateDay(pending.date)
  }, [compact, compactView, hasPageRow, leftCollapsed])

  // The compact app bar (make-the-phone-read-like-an-app, design D3). The title
  // follows the view: the open item on the editor, the folder on the navigation
  // view, "Details" on the meta view. The editor's title locates the open item
  // when it supports it, and carries the open page's row actions when it has a
  // row. Built from state that changes on navigation rather than on a keystroke,
  // so typing never rebuilds it.
  const barTitle =
    compactView === 'nav'
      ? activeFolder?.name || 'Folders'
      : compactView === 'meta'
        ? 'Details'
        : mode === 'results'
          ? 'Search results'
          : activePath === null
            ? 'Folio'
            : mode === 'board'
              ? boardStem(activePath)
              : mode === 'sheet' || mode === 'html'
                ? baseName(activePath)
                : (page?.title ?? stem(activePath))
  const barTitleAction =
    compactView !== 'editor'
      ? undefined
      : journalDay !== null
        ? handleLocateDay
        : canRevealPage
          ? handleRevealPage
          : undefined
  const barTitleLabel =
    compactView !== 'editor' || activePath === null
      ? undefined
      : journalDay !== null
        ? `Show ${barTitle} in the Journal calendar`
        : canRevealPage
          ? `Reveal ${barTitle} in Files`
          : undefined
  const barActions = useMemo<RowMenuItem[]>(() => {
    if (!compact || compactView !== 'editor' || mode !== 'page' || activePath === null) return []
    if (openPageRow === undefined) return []
    return [
      {
        label: openPageRow.pinned ? 'Unfavorite' : 'Favorite',
        onSelect: () => handleFavorite(activePath),
      },
      ...(openPageRule !== undefined
        ? [
            {
              label: 'Remove reminder',
              description: describeSchedule(openPageRule),
              onSelect: () => handleRemoveReminderFor(activePath),
            },
          ]
        : []),
      { label: 'Present', onSelect: () => handlePresent(activePath) },
    ]
  }, [
    compact,
    compactView,
    mode,
    activePath,
    openPageRow,
    openPageRule,
    handleFavorite,
    handleRemoveReminderFor,
    handlePresent,
  ])

  // Loading state (indexing-loading-state): while an active folder with
  // storage is building its index, the graph is null — the panes show
  // placeholders instead of empty content. No active folder (brand empty
  // state) and pending-permission folders (no storage) stay outside it.
  const indexing = graph === null && activeFolder?.storage !== undefined
  // While the app reopens its stored folder, the same panes show the same
  // placeholders (show-what-is-loading, design D1): a start that settles inside
  // the hold shows nothing at all, so a warm folder goes straight to content.
  const restoring = useDelayedFlag(status === 'restoring')
  const shellLoading = restoring || indexing

  // Search corpus: pages with content from the live graph, plus one document
  // per vault asset (search-assets-by-name, design D1) — the same `assets/`
  // inventory the sidebar lists, matched by label and never read. Memoized on
  // graph identity, so the hand-over to the search runner happens on save or
  // scan and never on a keystroke (move-search-off-the-main-thread, design D1).
  const searchCorpus = useMemo(
    () =>
      graph
        ? [
            ...[...graph.pages.values()].map((page) => ({
              path: page.path,
              title: page.title,
              kind: page.kind,
              text: page.content,
            })),
            ...graph.assets.map(assetSearchDoc),
            ...graph.boards.map(boardSearchDoc),
          ]
        : [],
    [graph],
  )

  // The search engine (move-search-off-the-main-thread): created once, fed the
  // corpus whenever its identity changes, and disposed on unmount. Chromium
  // answers in a worker, so typing stays at frame budget at any vault size;
  // jsdom and a browser without workers answer in-process through the same
  // ranking.
  const searchRunner = useSearchRunner(searchCorpus)

  // Reference-completion pool (add-reference-autocomplete, design D2/D8): the
  // index's resolvable names in page order, rebuilt only when the graph or the
  // pins change, never per keystroke. The editor asks this through the adapter.
  const suggestPool = useMemo(() => (graph ? candidateNames(graph, pins) : []), [graph, pins])
  const suggest = useMemo(
    () =>
      (query: string): Suggestion[] =>
        suggestPages(query, suggestPool),
    [suggestPool],
  )

  // Destination-completion pool (add-asset-references, design D4): every vault
  // path that is not a page, labelled as the sidebar labels it and carrying the
  // image flag an image's destination narrows by. Keyed on the file set, which a
  // page save does not change (src/vault/index.ts `patchPage`), so a save does
  // not rebuild it.
  const vaultFiles = graph?.files
  const filePool = useMemo(() => (vaultFiles ? fileCandidates(vaultFiles) : []), [vaultFiles])
  const suggestFileRows = useMemo(
    () =>
      (query: string, onlyImages: boolean): Suggestion[] =>
        suggestFiles(query, filePool, onlyImages),
    [filePool],
  )

  // Board-completion pool (add-whiteboards, design D2): one row per resolvable
  // board name. Keyed on the board name map, which a page save does not change.
  const boardNameIndex = graph?.boardsByName
  const boardPool = useMemo(
    () => (boardNameIndex ? boardCandidates(boardNameIndex) : []),
    [boardNameIndex],
  )
  const suggestBoardRows = useMemo(
    () =>
      (query: string): Suggestion[] =>
        suggestBoards(query, boardPool),
    [boardPool],
  )

  const shellClass = `app-shell${leftFolded ? ' left-collapsed' : ''}${
    rightFolded ? ' right-collapsed' : ''
  }${compact ? ` view-${compactView}` : ''}`

  return (
    <div className={shellClass}>
      <div className="workspace">
        {/* The compact app bar (make-the-phone-read-like-an-app): one per view,
            naming it and carrying the open page's actions. Wide has no bar. */}
        {compact && (
          <CompactBar
            title={barTitle}
            titleAction={barTitleAction}
            titleLabel={barTitleLabel}
            actions={barActions}
            status={
              activePath === null
                ? null
                : saveStateLabel({
                    saveState: mode === 'board' ? boardSaveState : saveState,
                    newPage,
                    indexing,
                    restoring,
                    conflicted: mode === 'page' && pageConflict,
                  })
            }
          />
        )}
        {/* The strips are the wide composition's: the compact shell shows one
            view at a time and has nothing to fold (design D1). */}
        {!compact && (
          <PaneCollapseToggle
            side="left"
            collapsed={leftCollapsed}
            controls="folder-rail sidebar-pane"
            onToggle={() => setLeftCollapsed((v) => !v)}
          />
        )}
        <div className="view-layer layer-nav">
          <FolderRail
            status={status}
            folders={folders}
            activeId={activeId}
            // The brand returns home (close-folders): no active folder, folders
            // stay on the rail. The activeFolder?.id effect resets the page.
            onHome={() => void goHome()}
            // The rail's search trigger opens the spotlight; it is disabled while
            // no vault is usable, matching search's scoped rule.
            onSearch={() => setSearchOpen(true)}
            searchDisabled={!canSearch}
            // The tour is the demo's control (tour-lives-in-the-demo): App
            // supplies it only while the demo vault is open on a wide viewport,
            // so the rail's bottom slot holds the tour there and feedback
            // everywhere else.
            onTour={onTour}
            // The prerelease switch (restored for open-html-files-in-app): an
            // app-level browser preference, never written to the vault.
            prerelease={prerelease}
            onTogglePrerelease={() => setPrerelease(!prerelease)}
            // Closing a folder forgets it; closing the active one returns home
            // (close-folders). The activeFolder?.id effect resets the page.
            onClose={(id) => void closeFolder(id)}
            onAdd={
              canOpen
                ? () => {
                    resetOpenPage()
                    void addFolder()
                  }
                : undefined
            }
            onActivate={handleActivate}
            collapsed={leftFolded}
          />
          <Sidebar
            ref={sidebarRef}
            collapsed={leftFolded}
            rows={sidebarRows}
            journalEntries={journalEntries}
            activePath={activePath}
            onSelect={handleSelect}
            onOpenAsset={handleOpenAsset}
            onOpenBoard={handleOpenBoard}
            onFavorite={handleFavorite}
            onPresent={handlePresent}
            canBack={canBack}
            canForward={canForward}
            onBack={handleBack}
            onForward={handleForward}
            canToday={graph !== null}
            onToday={handleToday}
            reminderTarget={reminderTarget}
            reminderRules={reminderRules}
            onRemind={handleRemind}
            onRemoveReminderFor={handleRemoveReminderFor}
            hasVault={graph !== null}
            loading={shellLoading}
            today={today}
            todayTick={todayTick}
          />
        </div>
        <div className="view-layer layer-main">
          {mode === 'results' ? (
            <SearchResultsView
              // Keyed on the query: editing the query while the view is open
              // remounts it, resetting page and active row to the new set.
              key={searchQuery}
              query={searchQuery}
              results={searchResults}
              onOpen={handleSelect}
              onOpenAsset={handleOpenAsset}
              onOpenBoard={handleOpenBoard}
              onClose={() => setMode('page')}
            />
          ) : mode === 'board' ? (
            // A board opens in the main pane (add-whiteboards, design D5). The
            // scene is read on open; until it lands, the pane shows an empty
            // board-shaped placeholder rather than the editor's notes hint.
            boardScene === null ? (
              <div className="board-placeholder" aria-busy="true" />
            ) : (
              <BoardView
                // Keyed by path: switching boards remounts rather than mutating.
                key={activePath ?? 'board'}
                initialScene={boardScene}
                // The blank-board note's token (add-board-empty-state-note): the
                // board's filename stem, which is what a `#!` reference resolves
                // to — not the `boardName` label (the path inside `boards/`).
                boardToken={
                  activePath !== null && isBoardReferenceable(boardStem(activePath))
                    ? boardToken(boardStem(activePath), 'word')
                    : null
                }
                onChange={handleBoardEdit}
              />
            )
          ) : mode === 'sheet' ? (
            // A spreadsheet opens in the main pane (open-spreadsheets-in-app).
            // App only enters sheet mode after the read lands, so the sheet
            // state carries the File; the key remounts on a path switch.
            sheet !== null && sheet.path === activePath ? (
              <SheetView key={sheet.path} file={sheet.file} />
            ) : (
              <div className="sheet-placeholder" aria-busy="true" />
            )
          ) : mode === 'html' ? (
            // An HTML file opens in the main pane (open-html-files-in-app).
            // App enters HTML mode only after the read lands; the key remounts
            // on a path switch. With the gate off the pane holds a closing
            // placeholder rather than briefly mounting the editor for a file.
            htmlEnabled && htmlFile !== null && htmlFile.path === activePath ? (
              <HtmlView key={htmlFile.path} file={htmlFile.file} />
            ) : (
              <div className="html-placeholder" aria-busy="true" />
            )
          ) : (
            <EditorPane
              // Keyed by the pane's identity (see `paneKey`): each page gets a
              // fresh editor seeded with its draft-or-index content; switching
              // pages remounts it, and so does a refresh that re-seeds the draft
              // from an edit made outside the app.
              key={paneKey}
              ref={editorRef}
              page={page}
              initialContent={initialContent}
              // Where a step landed (restore-the-place-you-left): the pane opens
              // there instead of at the top.
              initialScroll={initialScroll}
              // Where this page is left at, as it scrolls.
              onPlace={handlePlace}
              onChange={handleEdit}
              onReady={handleEditorReady}
              // The frame belongs to the page it was located on, so a pane
              // showing any other page is handed no mark.
              highlight={matchHighlight?.path === activePath ? matchHighlight : null}
              onOpenReference={handleOpenReference}
              onBoardLink={handleOpenBoard}
              // A `.xlsx`/`.xls` link opens in the sheet view
              // (open-spreadsheets-in-app).
              onSheetLink={handleOpenSheet}
              // An `.html`/`.htm` link opens in the HTML view while the gate
              // is on; with the gate off it keeps the default download path.
              onHtmlLink={htmlEnabled ? handleOpenHtml : undefined}
              suggest={suggest}
              suggestBoards={suggestBoardRows}
              suggestFiles={suggestFileRows}
              onAttachFiles={storage ? (files) => copyDroppedFiles(storage, files) : undefined}
              // Vault images (render-vault-images): the pane resolves a page's
              // asset references through the active folder's storage, and does
              // nothing without one.
              readAsset={storage ? (path) => storage.readBinary(path) : undefined}
              // While restoring, avoid a one-frame "open a folder" flash; once
              // settled, only an actually usable folder keeps the notes hint,
              // and a browser with no folder picker gets the requirement instead
              // of an instruction it cannot follow (warn-unsupported-browser).
              emptyHint={
                status === 'restoring' || activeFolder?.storage
                  ? 'notes'
                  : canOpen
                    ? 'open-folder'
                    : 'browser-unsupported'
              }
              // The guided demo is the primary no-folder action (add-guided-
              // demo): it needs no picker, so it is offered even where the
              // browser cannot open local folders.
              onDemo={
                status === 'ready' && activeFolder?.storage === undefined ? handleDemo : undefined
              }
              // The compact shell shows one view at a time and its rail —
              // where the add control lives — is on the navigation view only,
              // so the brand screen offers the same action itself
              // (make-the-app-usable-on-a-phone). Absent above the breakpoint,
              // where the rail is already on screen, and where the browser has
              // no folder picker.
              onOpenFolder={
                compact && canOpen && status === 'ready' && activeFolder?.storage === undefined
                  ? () => {
                      resetOpenPage()
                      void addFolder()
                    }
                  : undefined
              }
              // A stored folder whose permission is pending is the first action
              // (make-the-phone-read-like-an-app): one tap, the browser's Allow,
              // and the folder opens through the existing activation path.
              reconnect={
                status === 'ready' &&
                activeFolder !== undefined &&
                activeFolder.storage === undefined &&
                activeFolder.permission === 'prompt'
                  ? {
                      name: activeFolder.name,
                      onReconnect: () => handleActivate(activeFolder.id),
                    }
                  : undefined
              }
              // The demo's session-only rule stays in view on every page
              // (make-the-demo-notice-visible). A real vault passes false.
              demo={demoActive}
              // The brand screen's tour reference is a sentence, not a control
              // (tour-lives-in-the-demo): it names the guided demo and its rail's
              // tour control, above the breakpoint only, where that control exists.
              tourHint={!compact}
              loading={shellLoading}
            />
          )}
        </div>
        <div className="view-layer layer-meta">
          <MetaPanel
            // The meta panel is page metadata in page mode; in board mode it
            // shows the board's referrers instead (add-whiteboards). Both `page`
            // reads below derive from the last-known ref (the same quirk the
            // StatusBar props suppress).
            /* oxlint-disable react/refs */
            pageOpen={mode === 'page' && page !== null}
            contents={mode === 'page' ? contentsRows : []}
            links={linkRows}
            activePath={mode === 'page' ? activePath : null}
            boardOpen={mode === 'board'}
            boardReferrers={boardReferrerRows}
            onSelect={handleSelect}
            onLocate={handleLocate}
            onOpenAsset={handleOpenAsset}
            loading={shellLoading}
            shortcuts={<ShortcutsList onApply={applyShortcut} canApply={canApply} />}
            /* oxlint-enable react/refs */
            collapsed={rightFolded}
          />
        </div>
        {!compact && (
          <PaneCollapseToggle
            side="right"
            collapsed={rightCollapsed}
            controls="meta-panel"
            onToggle={() => setRightCollapsed((v) => !v)}
          />
        )}
      </div>
      {compact ? (
        <CompactNavBar view={compactView} onSelect={selectCompactView} />
      ) : (
        <StatusBar
          pagePath={activePath}
          saveState={mode === 'board' ? boardSaveState : saveState}
          newPage={newPage}
          indexing={indexing}
          restoring={restoring}
          // The elsewhere-edit signal (warn-a-dirty-page-changed-elsewhere,
          // released by release-the-elsewhere-edit-signal): shipped in every
          // build, so the label and its control are never gated.
          conflicted={mode === 'page' && pageConflict}
          onTakeDisk={takeDiskVersion}
          // Using the file it reads (reload-the-open-page-from-disk): App
          // decides when the item has a file, so the bar renders from the prop.
          onReload={canReload ? handleReload : undefined}
          reloadFailed={mode === 'page' && reloadFailed}
          // The active vault's name and the notes it holds: the index's page
          // count once it lands, and the folder's own count of notes by the same
          // rule before that (count-the-folders-notes-in-the-status-bar).
          vaultName={activeFolder?.storage ? activeFolder.name : undefined}
          noteCount={graph ? graph.pages.size : activeFolder?.noteCount}
          onRevealPage={canRevealPage ? handleRevealPage : undefined}
          onLocateDay={journalDay !== null ? handleLocateDay : undefined}
        />
      )}
      {/* Search spotlight (replace-header-with-spotlight): a modal overlay in
          every app state. Keyed on the folder so a switch remounts it and
          clears the query (search: scoped to the active vault). */}
      <SearchSpotlight
        key={activeFolder?.id ?? 'none'}
        open={searchOpen}
        runner={searchRunner}
        // The search chord lives on `document`, so it can fire over the tour;
        // closing the tour first keeps two overlays from stacking (add-app-tour).
        onOpen={() => {
          setTourOpen(false)
          setSearchOpen(true)
        }}
        onClose={() => setSearchOpen(false)}
        disabled={graph === null}
        onSelect={handleSelect}
        onOpenAsset={handleOpenAsset}
        onOpenBoard={handleOpenBoard}
        onQueryResult={handleQueryResult}
        onSeeAll={handleOpenResults}
      />
      {/* The replacement confirmation (confirm-replacing-a-reminder): a page has
          one reminder, so a day-menu choice that would replace an existing rule
          waits here until the user confirms it. */}
      {pendingReminder !== null && openPageRule !== undefined && reminderTarget !== null ? (
        <ConfirmReminderReplace
          page={reminderTarget}
          from={openPageRule}
          to={pendingReminder}
          onCancel={() => setPendingReminder(null)}
          onConfirm={confirmReminderReplace}
        />
      ) : null}
      {/* The reload confirmation (reload-the-open-page-from-disk, design D4): a
          page with unsaved edits waits here until the user accepts that the
          file's text replaces them. */}
      {pendingReload !== null && pendingReload === activePath ? (
        <ConfirmReload
          page={pendingReload.slice(pendingReload.lastIndexOf('/') + 1)}
          onCancel={() => setPendingReload(null)}
          onConfirm={confirmReload}
        />
      ) : null}
      {/* The app tour (add-app-tour): a modal overlay over the shell while
          open. Closing is a state flip, so nothing about the shell changes. */}
      <Tour open={tourOpen} onClose={() => setTourOpen(false)} />
      {/* The presentation deck (add-presentations): a modal overlay over the
          shell while open. Closing is a state flip, so the editor underneath
          returns exactly as it was, and nothing is written to the vault. */}
      {slides !== null ? (
        <PresentationView
          slides={slides}
          onClose={closeDeck}
          readAsset={storage ? (path) => storage.readBinary(path) : undefined}
        />
      ) : null}
    </div>
  )
}

export default App
