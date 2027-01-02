import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { CSSProperties, ClipboardEvent, DragEvent, Ref } from 'react'
import { FolioMark } from '../FolioMark'
import type { EditorAdapter, StaticBlock } from '../editor/editor'
import { CodeMirrorAdapter } from '../editor/codemirror'
import type { Page } from '../page'
import type { ReferenceKind } from '../vault/parse'
import type { Suggestion } from '../vault/suggest'
import { collectFiles, withPastedName } from './dropAssets'
import { dragRefText, hasDragRef, readDragRef } from './dragRefs'
import { linkForAsset } from '../vault/link'
import {
  createAssetImages,
  releaseAssetImages,
  syncAssetImages,
  type AssetImages,
} from '../editor/assetImages'
import { createDiagrams, type Diagrams } from '../editor/diagrams'
import { noVaultReader } from '../vault/assetOpen'
import styles from './EditorPane.module.css'

// The editor surface for an open page (design D1/D2). The pane owns the DOM
// element and the lifecycle; the adapter behind `EditorAdapter` owns the editor
// (ADR-0010). App keys this component by page path, so each page gets a fresh
// editor seeded with its initial content (draft-or-index), and switching pages
// remounts rather than mutating a live document.

// The hint shown at the document start while a page has no content
// (journal-home, page-editing spec); it lives only in the pane, never in the
// document or the serialized markdown.
const PLACEHOLDER = 'Start typing…'

// The unsupported-browser warning (warn-unsupported-browser): the picker is
// Chromium-only, so the screen names the requirement as a warning rather than
// telling the user to open a folder they have no way to open
// (highlight-the-browser-warning).
const BROWSER_WARNING_TITLE = 'Chrome, Edge, or Brave required'
const BROWSER_WARNING_BODY =
  'Folio opens local folders with the File System Access API, which needs a Chromium-based browser. You can still open the guided demo below.'

// The brand screen's line, by hint variant. The unsupported-browser state uses
// the warning callout instead.
const EMPTY_HINTS: Record<'notes' | 'open-folder', string> = {
  notes: 'Your notes appear here.',
  'open-folder': 'Open a folder to begin.',
}

// The brand screen's introduction (add-landing-page-info, simplify-the-brand-
// screen): one sentence under the headline, once the no-folder state has
// settled. It says what Folio is; the facts below it are read by scanning
// rather than by reading a paragraph.
const BRAND_DESCRIPTION =
  'Folio is a local-first notes app: your Markdown folder is the database, and your notes stay on your machine.'

// What the app does, as label/detail pairs (simplify-the-brand-screen, design
// D2). The same three facts the paragraph used to carry, in the reference
// grammar the tour's editor step and ADR-0024's board form use, so the two do
// not drift.
const BRAND_FACTS = [
  { label: 'Pages & journals', detail: 'Plain Markdown files' },
  { label: 'Wiki links', detail: '#word or #[[Page]]' },
  { label: 'Whiteboards', detail: '#!board' },
] as const

// Line-number gutter (line-numbers change, design D3): the single shared
// anchor rule (src/lineAnchors.ts) provides one canonical start line per
// top-level block; this module binds those lines to the block DOM. Numbers
// are dimmed 12px markers in the document's left margin, inert to input, and
// recentered on every edit / reflow.

// Keyboard-shortcuts reference (apply-shortcuts-on-click): the app applies a
// chord by asking the editor to replay it, and this is the whole surface it
// reaches through — one method, so App never depends on the editor's contract.
export type EditorPaneHandle = {
  /** Apply a keyboard chord to the editor, as pressing it would. */
  applyChord: (chord: string) => boolean
  /** Append Markdown at the end of the open document (add-reminders): the
   *  reminder list records an occurrence through this, so it does not depend
   *  on where the caret is. */
  appendMarkdown: (markdown: string) => void
  /** The open document's top-level blocks for a presentation
   *  (add-presentations); reading them changes nothing. */
  staticBlocks: () => StaticBlock[]
  /** Take focus back into the caret's surface (add-compact-mobile-shell): the
   *  compact shell covers the editor with a view of its own, and the platform
   *  drops focus when the control that held it is hidden. */
  focus: () => void
}

// The unsupported-browser warning (highlight-the-browser-warning): the app's one
// blocking condition on the brand screen. It is a warning surface with its own
// heading, not a recolored tagline, and it points at the demo that still works.
function BrowserWarning() {
  return (
    <div className={styles.browserWarning} role="note">
      <svg
        className={styles.browserWarningIcon}
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 3 2.5 20h19L12 3Z" />
        <path d="M12 9v5" />
        <path d="M12 17.5h.01" />
      </svg>
      <div>
        <p className={styles.browserWarningTitle}>{BROWSER_WARNING_TITLE}</p>
        <p className={styles.browserWarningBody}>{BROWSER_WARNING_BODY}</p>
      </div>
    </div>
  )
}

// The demo's session-only rule (make-the-demo-notice-visible): the Welcome page
// says it, and this strip keeps it in view on every page after the reader has
// scrolled past that paragraph. Presentational only: no control, no state.
function DemoNotice() {
  return (
    <p className={styles.demoNotice} role="note">
      <span className={styles.demoNoticeLabel}>Demo</span>
      <span>Changes last for this session and are never saved to your disk.</span>
    </p>
  )
}

export function EditorPane({
  page,
  initialContent,
  initialScroll,
  onPlace,
  onChange,
  emptyHint = 'notes',
  tourHint = false,
  onDemo,
  onOpenFolder,
  reconnect,
  demo = false,
  onReady,
  loading = false,
  onAttachFiles,
  onOpenReference,
  onBoardLink,
  onSheetLink,
  onHtmlLink,
  readAsset,
  suggest,
  suggestBoards,
  suggestFiles,
  highlight,
  ref,
}: {
  page: Page | null
  initialContent: string
  /** The offset to open this page at, when a step along the session trail
   *  landed on it (restore-the-place-you-left): where it was left. Absent, the
   *  page opens at the top like any other. Read at mount and never again, so a
   *  later change cannot yank a reader who has scrolled. */
  initialScroll?: number
  /** Where this page is left at, reported as it scrolls, so App can reopen it
   *  there after Back or Forward. Called once per scroll event with a number
   *  and nothing else: it is not a render path. */
  onPlace?: (path: string, top: number) => void
  onChange: (markdown: string) => void
  /** The blocks to frame on open (frame-every-matching-block), with a nonce so
   *  the same blocks can be located again. Null, or an empty list, clears the
   *  frames. */
  highlight?: { blocks: number[]; nonce: number } | null
  /** Which copy the brand screen shows when no page is open: the notes hint,
   *  the open-a-folder instruction, or — where the browser has no local-folder
   *  picker — the browser requirement instead of an instruction that cannot be
   *  followed (warn-unsupported-browser). */
  emptyHint?: 'notes' | 'open-folder' | 'browser-unsupported'
  /** The brand screen names where the app tour is taken
   *  (tour-lives-in-the-demo): App supplies it above the compact breakpoint,
   *  where the guided demo's rail carries the tour control. Absent, the footer
   *  carries the issue line alone, because the tour does not exist there and the
   *  screen never names a control a user cannot reach. */
  tourHint?: boolean
  /** Opens the guided demo (add-guided-demo). Offered in every no-folder state,
   *  including where the browser cannot open a local folder, because the demo
   *  is virtual. Absent once a vault is open. */
  onDemo?: () => void
  /** Opens the folder picker from the brand screen
   *  (make-the-app-usable-on-a-phone). App supplies it only at the compact
   *  breakpoint, where the shell hides the rail that otherwise carries the
   *  action, so its presence is also what makes it the screen's primary action
   *  and the demo its secondary one. */
  onOpenFolder?: () => void
  /** A stored folder whose permission is pending
   *  (make-the-phone-read-like-an-app): its name and the request call. Present,
   *  the screen leads with "Continue with <name>", the one action that gets a
   *  returning user back into their notes after a cold start. */
  reconnect?: { name: string; onReconnect: () => void }
  /** The open vault is the session-only demo: show its persistent notice at the
   *  top of the pane (make-the-demo-notice-visible). False for a real vault. */
  demo?: boolean
  /** The editor has mounted and applied its initial content. App uses this to
   *  present a page it just opened (add-row-context-menu, navigate-then-
   *  present): the document is live, so its blocks are ready to derive. Fires
   *  once per mount, after the seed lands. */
  onReady?: () => void
  /** The active folder's index is building (indexing-loading-state). */
  loading?: boolean
  /** Copy files into the vault and resolve with the landed asset paths; fed by
   *  both the drop and the paste gesture. */
  onAttachFiles?: (files: File[]) => Promise<string[]>
  /** Read a vault file's bytes, so a vault image reference can render
   *  (render-vault-images). Absent without a vault: references then render as
   *  they did before, and no read is attempted. */
  readAsset?: (path: string) => Promise<Blob>
  /** Open the page a reference badge points at (add-reference-badges), or the
   *  board a board badge points at (add-whiteboards). `kind` says which. */
  onOpenReference?: (target: string, kind: ReferenceKind) => void
  /** Open the board a link to a `.excalidraw` path points at (add-whiteboards:
   *  the extension decides the view). */
  onBoardLink?: (path: string) => void
  /** Open the sheet a link to a `.xlsx`/`.xls` path points at
   *  (open-spreadsheets-in-app). Absent where the editor is rendered without
   *  an app handler, so such links keep the default window/download path. */
  onSheetLink?: (path: string) => void
  /** Open the HTML view a link to an `.html`/`.htm` path points at
   *  (open-html-files-in-app). Absent while the gate is off, so such links
   *  keep the default download path. */
  onHtmlLink?: (path: string) => void
  /** Completion candidates for the reference being typed
   *  (add-reference-autocomplete); the app answers by page name. */
  suggest?: (query: string) => Suggestion[]
  /** Completion candidates for a `#!` board reference being typed
   *  (add-whiteboards); the app answers by board name. */
  suggestBoards?: (query: string) => Suggestion[]
  /** Completion candidates for a link destination being typed
   *  (add-asset-references); the app answers with the vault's files, narrowed
   *  to images when an image's destination is being written. */
  suggestFiles?: (query: string, onlyImages: boolean) => Suggestion[]
  /** The app's handle on the editor (apply-shortcuts-on-click). */
  ref?: Ref<EditorPaneHandle>
}) {
  const paneRef = useRef<HTMLElement>(null)
  const mountRef = useRef<HTMLDivElement>(null)
  const adapterRef = useRef<EditorAdapter | null>(null)
  // Vault image URLs for this page (render-vault-images): created when this
  // pane's editor mounts, revoked when it is torn down. A ref, because the pass
  // runs from the adapter's change listener rather than from render — and one
  // allocation per mount, not per render.
  const assetsRef = useRef<AssetImages | null>(null)
  /** The drawing runtime for this page, created with the editor and released
   *  with it (add-mermaid-diagrams): what a drawing holds follows this pane. */
  const diagramsRef = useRef<Diagrams | null>(null)
  // The reader is captured once per mount but must read through the live prop:
  // a folder switch changes the vault behind it.
  const readAssetRef = useRef(readAsset)
  useEffect(() => {
    readAssetRef.current = readAsset
  })

  // Read at call time, so a page switch (which remounts this pane) simply swaps
  // the adapter the handle forwards to.
  useImperativeHandle(
    ref,
    () => ({
      applyChord: (chord: string) => adapterRef.current?.applyChord(chord) ?? false,
      appendMarkdown: (markdown: string) => adapterRef.current?.appendMarkdown(markdown),
      staticBlocks: () => adapterRef.current?.staticBlocks() ?? [],
      focus: () => adapterRef.current?.focus(),
    }),
    [],
  )

  // Empty-page placeholder (journal-home): seeded from the mount content and
  // kept current on every edit, so an empty page invites typing and emptying
  // a page brings the hint back (data-empty gates the CSS ::before).
  const [isEmpty, setIsEmpty] = useState(initialContent.trim() === '')

  // Reset scroll only when the open page actually changes (`path` is the
  // navigation identity, ADR-0013 — the page object reference changes on
  // every index rebuild, which would yank the pane to the top after a save).
  // This is the fresh-open rule. A step along the session trail is handed an
  // offset instead, applied by the mount effect once the content is in
  // (restore-the-place-you-left, D5): setting it here would clamp to 0 against
  // an editor that does not exist yet.
  useEffect(() => {
    if (paneRef.current) paneRef.current.scrollTop = 0
  }, [page?.path])

  // Same live-prop reason as the completion sources: a step's callback is not
  // this pane's identity, and the listener is added once per pane.
  const onPlaceRef = useRef(onPlace)
  useEffect(() => {
    onPlaceRef.current = onPlace
  })

  // Where this page is left at (restore-the-place-you-left, D2). The pane owns
  // the scroll container, so the pane reports: one number per scroll event,
  // through a ref, so nothing renders and nothing is allocated.
  useEffect(() => {
    const pane = paneRef.current
    const path = page?.path
    if (!pane || path === undefined) return
    const report = () => onPlaceRef.current?.(path, pane.scrollTop)
    pane.addEventListener('scroll', report, { passive: true })
    return () => pane.removeEventListener('scroll', report)
  }, [page?.path])

  // A search match is marked after the content settles (mark-search-matches-on-
  // the-page). `ready` gates the same-page effect so a remount does not mark
  // before the editor holds the page.
  const highlightRef = useRef(highlight)
  highlightRef.current = highlight
  const readyRef = useRef(false)

  // Vault images (render-vault-images, bound-image-render-cost): the document's
  // image references point at vault paths the browser cannot fetch, so the
  // rendered element is pointed at the file's bytes instead. This pass only
  // registers images with the pane's viewport observer and re-applies bytes
  // already read; the reads themselves happen as images enter view, so a
  // keystroke reads nothing and an off-screen image holds no bytes (design
  // D1-D3). A no-op without a vault reader.
  const updateImages = () => {
    const el = mountRef.current
    const read = readAssetRef.current
    const assets = assetsRef.current
    if (!el || !read || !assets) return
    syncAssetImages(el, assets, read)
  }

  // Reference activation reads through a ref: the mount effect runs once, but
  // App's handler is recreated as the graph changes (every save), and a badge
  // click must resolve against the live graph, not the mount-time one.
  const openReferenceRef = useRef(onOpenReference)
  const boardLinkRef = useRef(onBoardLink)
  const sheetLinkRef = useRef(onSheetLink)
  const htmlLinkRef = useRef(onHtmlLink)
  const suggestBoardsRef = useRef(suggestBoards)
  useEffect(() => {
    openReferenceRef.current = onOpenReference
    boardLinkRef.current = onBoardLink
    sheetLinkRef.current = onSheetLink
    htmlLinkRef.current = onHtmlLink
    adapterRef.current?.onSheetLink(onSheetLink ? (path) => sheetLinkRef.current?.(path) : null)
    adapterRef.current?.onHtmlLink(onHtmlLink ? (path) => htmlLinkRef.current?.(path) : null)
  }, [onOpenReference, onBoardLink, onSheetLink, onHtmlLink])

  // Same reason for the completion sources: the app's pools are replaced on
  // every save, and the editor mounts once per page.
  const suggestRef = useRef(suggest)
  useEffect(() => {
    suggestRef.current = suggest
  })
  const suggestFilesRef = useRef(suggestFiles)
  useEffect(() => {
    suggestFilesRef.current = suggestFiles
  })
  useEffect(() => {
    suggestBoardsRef.current = suggestBoards
  })

  // The drawing runtime (add-mermaid-diagrams, design D4/D10; shipped on by
  // release-mermaid-diagrams): created and released with the pane. It costs a
  // viewport observer and nothing else until a fence asks for a drawing, which
  // is why the pane mounts it whether or not a page holds a mermaid block.
  // Declared before the mount effect so the editor mounts with it in the ref.
  useEffect(() => {
    const runtime = createDiagrams({ root: paneRef.current })
    diagramsRef.current = runtime
    adapterRef.current?.setDiagrams(runtime)
    return () => {
      diagramsRef.current = null
      adapterRef.current?.setDiagrams(null)
      runtime.release()
    }
  }, [])

  // Mount the editor once per page instance (App keys by page path, so the
  // props captured here are this page's for the editor's whole life). Content
  // is applied after the editor exists (mount -> setContent). The cleanup
  // tears it down, so a remount (page switch or React StrictMode) starts
  // clean. Re-running on `onChange`'s per-render identity would remount the
  // editor mid-edit, and its behavior keys off the stable page path anyway,
  // so the dep list below is deliberately empty.
  /* oxlint-disable react/exhaustive-deps */
  useEffect(() => {
    const el = mountRef.current
    if (!el) return
    let cancelled = false
    // One editor, behind the seam (ADR-0010): the pane knows only
    // `EditorAdapter`, so the surface can change again without the pane
    // learning about it.
    const adapter: EditorAdapter = new CodeMirrorAdapter()
    adapterRef.current = adapter
    // The pane is the scroll container whose viewport decides which images are
    // needed (bound-image-render-cost, design D1): resolution follows what is
    // on screen, not every reference the page happens to contain.
    const assets = createAssetImages({ root: paneRef.current })
    assetsRef.current = assets
    // Diagrams (add-mermaid-diagrams, design D4/D10): the runtime is created by
    // its own effect, which may already have run (it is declared above), so the
    // adapter is handed whatever the pane holds now. Off, that is nothing, and
    // the editor installs no diagram field at all.
    adapter.setDiagrams(diagramsRef.current)
    // Placeholder bookkeeping rides the same edit stream that reaches App:
    // markdown empty ⇒ the doc is empty ⇒ show the hint.
    adapter.onChange((markdown) => {
      setIsEmpty(markdown.trim() === '')
      onChange(markdown)
    })
    // The rendered DOM changed: the editor mounted an image widget as it
    // scrolled into view, or dropped one as it left, so the pass re-registers
    // what is on screen (ADR-0028). The editor reports this with no document
    // change, which is why the change listener alone is not enough.
    adapter.onRender(() => updateImages())
    adapter.onReferenceClick((target, kind) => openReferenceRef.current?.(target, kind))
    adapter.onBoardLink((path) => boardLinkRef.current?.(path))
    adapter.onSheetLink(sheetLinkRef.current ? (path) => sheetLinkRef.current?.(path) : null)
    adapter.onHtmlLink(htmlLinkRef.current ? (path) => htmlLinkRef.current?.(path) : null)
    // Vault links (open-vault-assets): the bytes behind a link that points into
    // the vault, read at activation time through the live prop, exactly as the
    // image pass reads it. A pane with no reader leaves the adapter's own
    // reader in place, which answers nothing.
    adapter.setAssetReader((path) => readAssetRef.current?.(path) ?? noVaultReader(path))
    adapter.setSuggestionSource({
      pages: (query) => suggestRef.current?.(query) ?? [],
      boards: (query) => suggestBoardsRef.current?.(query) ?? [],
      files: (query, onlyImages) => suggestFilesRef.current?.(query, onlyImages) ?? [],
    })
    // Open at the place a step landed on, not at the top: the content is in, so
    // the document has a height to scroll through (restore-the-place-you-left,
    // D4). No offset means a fresh open, which the path effect already put at
    // the top.
    const restorePlace = () => {
      const top = initialScroll ?? 0
      const pane = paneRef.current
      if (top <= 0 || !pane) return
      pane.scrollTop = top
      // CodeMirror measures lazily, so the first set can clamp against a
      // document that has not drawn its full height yet. One retry on the next
      // frame fixes that — and a page that shrank since it was left simply
      // lands at its end. One retry, never a loop: the second frame writes
      // nothing.
      if (pane.scrollTop === top) return
      requestAnimationFrame(() => {
        const again = paneRef.current
        if (again) again.scrollTop = top
      })
    }

    void adapter
      .mount(el)
      .then(() => {
        if (cancelled) return
        return adapter.setContent(initialContent).then(() => {
          readyRef.current = true
          adapter.highlightBlocks(highlightRef.current?.blocks ?? [])
          updateImages()
          restorePlace()
          onReady?.()
        })
      })
      .catch(() => {
        // Mount failure keeps the pane as-is (empty surface, no error UI).
      })

    return () => {
      cancelled = true
      adapterRef.current = null
      // Release this page's image URLs with its editor (design D5).
      assetsRef.current = null
      releaseAssetImages(assets)
      void adapter.destroy()
    }
  }, [])
  /* oxlint-enable react/exhaustive-deps */

  // Locating a block on a page already open: the pane does not remount, so a
  // new request re-marks here, and a cleared highlight clears the mark.
  useEffect(() => {
    if (!readyRef.current) return
    adapterRef.current?.highlightBlocks(highlight?.blocks ?? [])
  }, [highlight])

  // File and reference intake (D5): something is always prevented so the
  // browser never navigates to a dropped file; anything that lands happens only
  // with a page open.
  const handleDragover = (e: DragEvent<HTMLElement>): void => {
    e.preventDefault()
    // A row dragged from the sidebar is a copy, not a move: it writes text and
    // leaves the vault alone, and the cursor should say so
    // (drag-references-into-editor).
    if (hasDragRef(e.dataTransfer)) e.dataTransfer.dropEffect = 'copy'
  }

  // Everything a drop inserts lands at the point it was released, not at the
  // caret (ADR-0023). The point is captured here and resolved by the editor,
  // which falls back to the caret when the document cannot hold the payload
  // there — including after an async copy, where the point is resolved when the
  // link is written (ponytail: a scroll during a second-scale asset copy lands
  // the link where the pointer is then; anchor mapping if that ever bites).
  const dropPoint = (e: DragEvent<HTMLElement>) => ({ left: e.clientX, top: e.clientY })

  const handleDrop = (e: DragEvent<HTMLElement>): void => {
    e.preventDefault()
    if (page === null) return
    // A row dragged from the sidebar names something the vault already holds,
    // so there is nothing to copy: it is written straight into the page
    // (drag-references-into-editor, design D5).
    const ref = readDragRef(e.dataTransfer)
    if (ref) {
      adapterRef.current?.insertMarkdown(dragRefText(ref), dropPoint(e))
      return
    }
    if (!onAttachFiles) return
    const files = collectFiles(e.dataTransfer)
    if (files.length === 0) return
    const point = dropPoint(e)
    void onAttachFiles(files).then((paths) => {
      // One insert for the whole batch: inserting each link at the same drop
      // point put the next one before the previous, so a multi-file drop read
      // backwards.
      if (paths.length > 0) {
        adapterRef.current?.insertMarkdown(paths.map(linkForAsset).join(''), point)
      }
    })
  }

  // Paste intake (attach-pasted-files): a clipboard carrying files and no text
  // is a screenshot or a copied file, and is attached exactly as a drop would
  // be. A clipboard with text belongs to the editor's markdown-aware paste,
  // whether or not files ride along, so this returns before touching it — a
  // decision made from the clipboard's content rather than from whether the
  // editor already handled the paste (design D2).
  const handlePaste = (e: ClipboardEvent<HTMLElement>): void => {
    if (page === null || !onAttachFiles) return
    if (e.clipboardData.getData('text/plain') !== '') return
    const files = collectFiles(e.clipboardData)
    if (files.length === 0) return
    e.preventDefault()
    void onAttachFiles(files.map(withPastedName)).then((paths) => {
      for (const path of paths) {
        adapterRef.current?.insertMarkdown(linkForAsset(path))
      }
    })
  }

  if (page === null) {
    return (
      <main
        ref={paneRef}
        data-tour="editor"
        onDragOver={handleDragover}
        onDrop={handleDrop}
        className={styles.pane}
      >
        {demo && <DemoNotice />}
        {loading ? (
          // Loading state (indexing-loading-state): decorative body-line
          // placeholders in place of the empty hint. The in-progress
          // "Indexing notes…" status is announced in the status bar, not here
          // (add-status-bar); the blocks themselves stay aria-hidden.
          <div className={styles.loadingState}>
            <div className={styles.skeletonDoc} aria-hidden="true">
              <span className={`skeleton ${styles.headingLine}`} />
              <span className={`skeleton ${styles.bodyLine}`} />
              <span className={`skeleton ${styles.bodyLine}`} />
              <span className={`skeleton ${styles.bodyLineShort}`} />
              <span className={`skeleton ${styles.bodyLine}`} />
              <span className={`skeleton ${styles.bodyLineShort}`} />
            </div>
          </div>
        ) : (
          // The brand screen (simplify-the-brand-screen): a hero, the actions
          // it offers, then the facts as a scannable row and a quiet footer.
          // Centering lives on the inner wrapper, so a short pane scrolls the
          // block instead of clipping its first band.
          <div className={styles.emptyState}>
            <div className={styles.emptyContent}>
              <div className={styles.hero}>
                <FolioMark className={styles.mark} />
                {emptyHint === 'browser-unsupported' ? (
                  <BrowserWarning />
                ) : (
                  <h1 className={styles.tagline}>{EMPTY_HINTS[emptyHint]}</h1>
                )}
                {/* The app's introduction (add-landing-page-info): what Folio
                    is. Shown once the no-folder state has settled — not during
                    the transitional `notes` hint, which exists to keep a stored
                    folder's restore from flashing the open-folder copy. */}
                {emptyHint !== 'notes' && <p className={styles.description}>{BRAND_DESCRIPTION}</p>}
              </div>
              {(onDemo || onOpenFolder || reconnect) && (
                <div className={styles.actions}>
                  {reconnect && (
                    <button type="button" className="btn-primary" onClick={reconnect.onReconnect}>
                      Continue with {reconnect.name}
                    </button>
                  )}
                  {onOpenFolder && (
                    <button
                      type="button"
                      className={reconnect ? 'btn-secondary' : 'btn-primary'}
                      onClick={onOpenFolder}
                    >
                      {reconnect ? 'Open a different folder' : 'Open folder'}
                    </button>
                  )}
                  {onDemo && (
                    <button
                      type="button"
                      className={reconnect || onOpenFolder ? 'btn-secondary' : 'btn-primary'}
                      onClick={onDemo}
                    >
                      Open the guided demo
                    </button>
                  )}
                </div>
              )}
              {/* What the app does (simplify-the-brand-screen): three labeled
                  facts instead of a sentence, one row where the pane is wide
                  and one column where it is not. */}
              {emptyHint !== 'notes' && (
                <ul className={styles.facts}>
                  {BRAND_FACTS.map((fact) => (
                    <li key={fact.label} className={styles.fact}>
                      <p className={styles.factLabel}>{fact.label}</p>
                      <p className={styles.factDetail}>{fact.detail}</p>
                    </li>
                  ))}
                </ul>
              )}
              <div className={styles.footerNote}>
                {emptyHint !== 'notes' && tourHint && (
                  <p className={styles.footerLine}>
                    New here? The guided demo is a worked example of every feature; the tour starts
                    from the ? at the bottom of the left rail.
                  </p>
                )}
                {/* The issue-reporting line (add-issue-report-note): where
                    bugs and feature requests go, with the repository link
                    inline. Shown in every no-folder state, below the import
                    action. */}
                <p className={styles.footerLine}>
                  Found a bug or have a feature request? Report it on{' '}
                  <a
                    className={styles.repoLink}
                    href="https://github.com/ypyl/folio"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Folio on GitHub"
                  >
                    GitHub
                  </a>
                  .
                </p>
              </div>
            </div>
          </div>
        )}
      </main>
    )
  }

  return (
    <main
      ref={paneRef}
      data-tour="editor"
      onDragOver={handleDragover}
      onDrop={handleDrop}
      onPaste={handlePaste}
      className={styles.pane}
    >
      {demo && <DemoNotice />}
      <article className={styles.document}>
        <div
          ref={mountRef}
          className={styles.editor}
          // Empty pages get an inline hint (journal-home): the surface's
          // CSS ::before reads it through the inheriting `--placeholder`
          // variable set here.
          data-empty={isEmpty || undefined}
          style={{ '--placeholder': `'${PLACEHOLDER}'` } as CSSProperties}
        />
      </article>
    </main>
  )
}
