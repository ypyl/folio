// Test-support fake of the editor seam (design D1), same role as
// vault/fakeHandle: implements exactly the contract EditorPane depends on,
// with a test hook to simulate user edits. Tests inject it by mocking the
// adapter module.

import type { DropPoint, EditorAdapter, StaticBlock, SuggestionSources } from './editor'
import type { Diagrams } from './diagrams'
import { blockStartLines } from '../lineAnchors'
import type { ReferenceKind } from '../vault/parse'
import type { Suggestion } from '../vault/suggest'

export class FakeEditor implements EditorAdapter {
  content = ''
  destructed = false
  mounted = false
  /** Every setContent call, in order — lets tests assert what the pane loaded. */
  readonly setContents: string[] = []
  /** Every insertMarkdown call, in order — lets tests assert what was inserted. */
  readonly insertions: string[] = []
  /** Every appendMarkdown call, in order (add-reminders). */
  readonly appends: string[] = []
  /** The drop point each insertMarkdown call carried, in the same order;
   *  `null` for a call that had none (drag-references-into-editor). */
  readonly insertionPoints: (DropPoint | null)[] = []
  /** Every applyChord call, in order — lets tests assert which key
   *  combination a click sent to the editor (apply-shortcuts-on-click). */
  readonly chords: string[] = []
  /** Every highlightBlocks call, in order (frame-every-matching-block). */
  readonly highlights: number[][] = []
  /** Static blocks the seam returns (add-presentations); tests set them and
   *  `staticBlocks()` hands them back unchanged. */
  blocks: StaticBlock[] = []
  /** How many times the shell took focus back (add-compact-mobile-shell). */
  focuses = 0
  private diagrams: Diagrams | null = null
  private listeners: ((markdown: string) => void)[] = []
  private renderListeners: (() => void)[] = []
  private referenceListeners: ((target: string, kind: ReferenceKind) => void)[] = []
  private boardLinkListeners: ((path: string) => void)[] = []
  private sheetLinkHandler: ((path: string) => void) | null = null
  private htmlLinkHandler: ((path: string) => void) | null = null
  /** Every attached vault reader, in order (open-vault-assets) — lets pane
   *  tests assert the pane wired one, and read a vault file as it would. */
  readonly assetReaders: ((path: string) => Promise<Blob>)[] = []
  private suggestionSources: SuggestionSources | null = null
  private host: HTMLElement | null = null

  /** Mirror the editor's top-level block DOM so pane tests can measure the
   *  gutter binding (the real editor is replaced by this fake). A block whose
   *  markdown carries an image reference renders an `<img>` for the first one,
   *  as the real adapter does — that is what vault-image resolution operates
   *  on. */
  private syncDoc(): void {
    if (!this.host) return
    this.host.querySelector('.fake-editor-surface')?.remove()
    const pm = document.createElement('div')
    pm.className = 'fake-editor-surface'
    const lines = this.content.split('\n')
    for (const line of this.blockLines()) {
      const block = document.createElement('div')
      const match = /!\[([^\]]*)\]\(([^)\s]+)\)/.exec(lines[line - 1] ?? '')
      if (match) {
        const img = document.createElement('img')
        img.setAttribute('src', match[2])
        img.setAttribute('alt', match[1])
        block.appendChild(img)
      }
      pm.appendChild(block)
    }
    this.host.appendChild(pm)
  }

  async mount(el: HTMLElement): Promise<void> {
    this.mounted = true
    this.host = el
    this.syncDoc()
  }

  async destroy(): Promise<void> {
    this.destructed = true
    this.listeners = []
    this.renderListeners = []
    this.referenceListeners = []
    this.boardLinkListeners = []
    this.sheetLinkHandler = null
    this.htmlLinkHandler = null
    this.suggestionSources = null
  }

  async setContent(markdown: string): Promise<void> {
    this.content = markdown
    this.setContents.push(markdown)
    this.syncDoc()
  }

  /** The top-level block start lines, used only to mirror the editor's block
   *  markup for pane tests; the adapter no longer exposes line numbers. */
  private blockLines(): number[] {
    if (this.content.trim() === '') return [1]
    return blockStartLines(this.content)
  }

  highlightBlocks(blocks: number[]): void {
    this.highlights.push(blocks)
  }

  staticBlocks(): StaticBlock[] {
    return this.blocks
  }

  focus(): void {
    this.focuses += 1
  }

  insertMarkdown(markdown: string, point?: DropPoint): void {
    this.emitChange(this.content + markdown)
    this.insertions.push(markdown)
    this.insertionPoints.push(point ?? null)
  }

  appendMarkdown(markdown: string): void {
    const prefix = this.content !== '' && !this.content.endsWith('\n') ? '\n' : ''
    this.emitChange(this.content + prefix + markdown)
    this.appends.push(markdown)
  }

  // The real adapter replays the chord through the editor's keymap; the fake
  // records it and reports that something claimed it.
  applyChord(chord: string): boolean {
    this.chords.push(chord)
    return true
  }

  onChange(listener: (markdown: string) => void): void {
    this.listeners.push(listener)
  }

  onRender(listener: () => void): void {
    this.renderListeners.push(listener)
  }

  onReferenceClick(listener: (target: string, kind: ReferenceKind) => void): void {
    this.referenceListeners.push(listener)
  }

  onBoardLink(listener: (path: string) => void): void {
    this.boardLinkListeners.push(listener)
  }

  onSheetLink(listener: ((path: string) => void) | null): void {
    this.sheetLinkHandler = listener
  }

  onHtmlLink(listener: ((path: string) => void) | null): void {
    this.htmlLinkHandler = listener
  }

  setAssetReader(reader: (path: string) => Promise<Blob>): void {
    this.assetReaders.push(reader)
  }

  setDiagrams(diagrams: Diagrams | null): void {
    this.diagrams = diagrams
  }

  /** Test hook: the drawing runtime the pane supplied, if any. */
  diagramsSupplied(): Diagrams | null {
    return this.diagrams
  }

  setSuggestionSource(sources: SuggestionSources): void {
    this.suggestionSources = sources
  }

  /** Test hook: what the adapter would offer for `query` right now. */
  suggest(query: string): Suggestion[] {
    return this.suggestionSources?.pages(query) ?? []
  }

  /** Test hook: what the destination picker would offer for `query` right now. */
  suggestFiles(query: string, onlyImages: boolean): Suggestion[] {
    return this.suggestionSources?.files(query, onlyImages) ?? []
  }

  /** Test hook: simulate activating a reference badge. */
  emitReferenceClick(target: string, kind: ReferenceKind = 'page'): void {
    for (const listener of this.referenceListeners) listener(target, kind)
  }

  /** Test hook: simulate activating a link whose destination is a board file. */
  emitBoardLink(path: string): void {
    for (const listener of this.boardLinkListeners) listener(path)
  }

  /** Test hook: simulate activating a link whose destination is a spreadsheet
   *  file (open-spreadsheets-in-app). Does nothing when no handler is attached. */
  emitSheetLink(path: string): void {
    this.sheetLinkHandler?.(path)
  }

  /** Test hook: simulate activating a link whose destination is an HTML file
   *  (open-html-files-in-app). Does nothing when no handler is attached. */
  emitHtmlLink(path: string): void {
    this.htmlLinkHandler?.(path)
  }

  /** Test hook: simulate a user edit producing `markdown`. */
  emitChange(markdown: string): void {
    this.content = markdown
    this.syncDoc()
    this.emitRender()
    for (const listener of this.listeners) listener(markdown)
  }

  /** Test hook: simulate the surface re-rendering (a document or viewport
   *  change) without changing the document, as a scroll does. */
  emitRender(): void {
    for (const listener of this.renderListeners) listener()
  }
}
