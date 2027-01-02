// The CodeMirror 6 adapter (ADR-0008 supersession, ADR-0010 seam). The page's
// Markdown text is the editor's document: nothing serializes, nothing keeps a
// document model, and every rendering is a view-only decoration over the text
// (ADR-0001, ADR-0009).
//
// Two decorations do all the rendering:
//   - `![alt](path)` is replaced by an image element while the caret is outside
//     the reference, so the file's bytes show in place; the source comes back
//     when the caret enters it, so the destination stays editable.
//   - `#word` / `#[[Page]]` / `#!word` / `#![[Board]]` get the reference chip's
//     class over their literal text, so the source stays visible and editable.
//
// Everything else is the document's own text. Cost is bounded by the visible
// region: the syntax tree is read over `visibleRanges`, the reference scan runs
// over those lines, and the image pass (src/editor/assetImages.ts) resolves only
// what the pane's viewport observer asks for (ADR-0028).

import {
  autocompletion,
  completionKeymap,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import {
  Compartment,
  EditorState,
  Facet,
  StateEffect,
  StateField,
  type Extension,
  type Range,
  type Text,
  type Transaction,
} from '@codemirror/state'
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  drawSelection,
  dropCursor,
  highlightSpecialChars,
  keymap,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'
import { tags } from '@lezer/highlight'
import { blockLineRange, blockStartLines } from '../lineAnchors'
import { REFERENCE_CLASS, blockType, renderBlock, renderInline } from '../markdown/render'
import {
  isBoardTarget,
  isHtmlTarget,
  isSheetTarget,
  isVaultImageDestination,
  openExternal,
  openVaultTarget,
  vaultTarget,
} from '../vault/assetOpen'
import { markdownDestination } from '../vault/link'
import {
  boardReferenceTrigger,
  boardToken,
  findReferenceRanges,
  linkDestinationTrigger,
  referenceToken,
  referenceTrigger,
} from '../vault/parse'
import { chordToKeyEventInit } from './chord'
import { codeHighlightStyles } from './codeHighlight'
import type { Diagrams } from './diagrams'
import { isDiagram } from './diagrams'
import type { DropPoint, EditorAdapter, SuggestionSources, StaticBlock } from './editor'

/** The located block's frame: the class every line of it carries, and the two
 *  roles that put the top and the bottom edge on its ends. The stylesheet draws
 *  the sides on the base class and the horizontal edges from the role classes,
 *  so a one-line block carries both roles and gets all four edges. */
const HIGHLIGHT_CLASS = 'folio-search-hit'
const HIGHLIGHT_FIRST_CLASS = 'folio-search-hit-first'
const HIGHLIGHT_LAST_CLASS = 'folio-search-hit-last'

/** The wrapper and control classes the pane's stylesheet already targets, so a
 *  vault image keeps its fit, its expand control, and its viewport-scoped
 *  resolution with no stylesheet change (ADR-0028). */
const IMAGE_WRAPPER_CLASS = 'folio-image'
const IMAGE_CONTROL_CLASS = 'folio-image-control'
const EXPANDED_ATTR = 'data-expanded'

/** The control's glyph, one path each on a 24-unit viewBox: arrows out to
 *  expand, arrows in to collapse. Drawn in this module because the control is
 *  built here and has no React component; the pane's stylesheet sizes it. */
const GLYPH_EXPAND = 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7'
const GLYPH_COLLAPSE = 'M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7'
const SVG_NS = 'http://www.w3.org/2000/svg'

/** The expand/collapse control's SVG glyph, stroked in the chip's
 *  `currentColor` so the stylesheet's color (and its hover brand) apply. */
function controlGlyph(): { svg: SVGSVGElement; path: SVGPathElement } {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '2')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  const path = document.createElementNS(SVG_NS, 'path')
  path.setAttribute('d', GLYPH_EXPAND)
  svg.append(path)
  return { svg, path }
}

/** A GFM task item's checkbox (ADR-0033). The pane's stylesheet paints it. */
const TASK_BOX_CLASS = 'folio-task'

/** A URL written bare in the text, which reads as a link (brand ink, no
 *  underline) without being a Markdown link. */
const URL_CLASS = 'folio-cm-url'

/** Decoration classes for the document's own Markdown syntax. */
const HEADING_CLASS = 'folio-cm-heading'
const FENCE_CLASS = 'folio-cm-fence'
/** The code block's panel: a full-width line class on every line of a fenced
 *  block, with first/last roles for the padded, rounded ends. The `FENCE_CLASS`
 *  mark keeps the block's text colour; only a line class can paint the line box
 *  an inline mark cannot reach (DESIGN.md — Code). */
const CODE_PANEL_CLASS = 'folio-cm-code'
const CODE_PANEL_FIRST_CLASS = 'folio-cm-code-first'
const CODE_PANEL_LAST_CLASS = 'folio-cm-code-last'
const QUOTE_CLASS = 'folio-cm-quote'
const MARKER_CLASS = 'folio-cm-marker'

/** A document range, as this module's own helpers pass it around. */
type DocRange = { from: number; to: number }

/** The effect that sets the located blocks' mark, and the field that holds it.
 *  The effect names one line range per located block, which is what
 *  `blockLineRange` answers; an empty list clears the mark. */
const setHighlight = StateEffect.define<{ from: number; to: number }[] | null>()

/** The field's value: the ranges the frames cover, and the decorations they
 *  drew. The ranges are carried so an edit can move them, rather than the
 *  decorations being mapped on their own: a line decoration moves with its line
 *  but is not created for a line an edit inserts, so mapping them alone would
 *  leave a gap in the sides wherever the user pressed Enter. */
type HighlightState = { ranges: DocRange[]; decorations: DecorationSet }

/** The decorations for the frames: one line decoration per line of each range,
 *  the ends carrying the role that draws their horizontal edge. */
function frameDecorations(doc: Text, ranges: DocRange[]): DecorationSet {
  const decorations: Range<Decoration>[] = []
  for (const range of ranges) {
    const first = doc.lineAt(range.from).number
    const last = doc.lineAt(Math.max(range.to, range.from)).number
    for (let number = first; number <= last; number += 1) {
      const classes = [HIGHLIGHT_CLASS]
      if (number === first) classes.push(HIGHLIGHT_FIRST_CLASS)
      if (number === last) classes.push(HIGHLIGHT_LAST_CLASS)
      decorations.push(Decoration.line({ class: classes.join(' ') }).range(doc.line(number).from))
    }
  }
  return Decoration.set(decorations, true)
}

/** The document positions a block's line range covers. */
function rangeOfLines(doc: Text, lines: { from: number; to: number }): DocRange {
  const first = Math.min(Math.max(lines.from, 1), doc.lines)
  const last = Math.min(Math.max(lines.to, first), doc.lines)
  return { from: doc.line(first).from, to: doc.line(last).to }
}

const highlightField = StateField.define<HighlightState>({
  create: () => ({ ranges: [], decorations: Decoration.none }),

  update(value, tr) {
    let ranges = value.ranges
    let set = false
    for (const effect of tr.effects) {
      if (!effect.is(setHighlight)) continue
      set = true
      ranges = (effect.value ?? []).map((lines) => rangeOfLines(tr.state.doc, lines))
    }
    if (tr.docChanged && ranges.length > 0) {
      // Each frame stays with the text it marks, so the block an edit splits or
      // extends is still the block it framed (page-editing: the mark is not
      // cleared by a document change). Mapping two positions per frame is
      // O(blocks located), which is bounded by the matches of the open page and
      // not by the document; the decorations are then redrawn for the ranges.
      ranges = ranges.map((range) => ({
        from: tr.changes.mapPos(range.from, -1),
        to: tr.changes.mapPos(range.to, 1),
      }))
    }
    // Nothing relevant moved: keep the value's identity, so a selection change
    // or a transaction that touches neither the frames nor the text rebuilds
    // nothing (AGENTS.md: hooks short-circuit on reference equality).
    if (!set && (!tr.docChanged || ranges.length === 0)) return value
    return { ranges, decorations: frameDecorations(tr.state.doc, ranges) }
  },

  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
})

/** A GFM task list item's marker, `[ ]` or `[x]`, as a checkbox. The text stays
 *  the document's: a press writes the opposite three characters in one edit, so
 *  the normal save persists it and the normal history undoes it. The widget
 *  carries no offset, which is what lets `eq` reuse the same element as the
 *  caret moves and the text above it grows (ADR-0033). */
class TaskCheckboxWidget extends WidgetType {
  private readonly checked: boolean

  constructor(checked: boolean) {
    super()
    this.checked = checked
  }

  eq(other: TaskCheckboxWidget): boolean {
    return other.checked === this.checked
  }

  toDOM(view: EditorView): HTMLElement {
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.className = TASK_BOX_CLASS
    box.checked = this.checked
    box.contentEditable = 'false'
    // The press is the box's, not the caret's (ADR-0033): the selection stays
    // where it was, so ticking an item does not move the reader elsewhere.
    box.addEventListener('mousedown', (event) => event.preventDefault())
    box.addEventListener('click', () => {
      // The offset is read now, not stored: the widget outlives edits above it.
      const from = view.posAtDOM(box)
      const marker = view.state.doc.sliceString(from, from + 3)
      if (!/^\[[ xX]\]$/.test(marker)) return
      view.dispatch({
        changes: { from, to: from + 3, insert: marker === '[ ]' ? '[x]' : '[ ]' },
      })
      view.focus()
    })
    return box
  }

  ignoreEvent(): boolean {
    // True is the widget default, stated because it is the decision: CodeMirror
    // leaves the press to the listeners above instead of placing the caret.
    return true
  }
}

/** A vault image reference: the wrapper and control the pane's stylesheet and
 *  asset pass already expect, so `syncAssetImages` finds the `<img>` by its
 *  vault-relative `src` exactly as it does today. Built only for a vault image
 *  destination, so a remote URL never becomes an image request. */
class ImageWidget extends WidgetType {
  private readonly url: string
  private readonly alt: string

  constructor(url: string, alt: string) {
    super()
    this.url = url
    this.alt = alt
  }

  eq(other: ImageWidget): boolean {
    return other.url === this.url && other.alt === this.alt
  }

  toDOM(): HTMLElement {
    const img = document.createElement('img')
    img.setAttribute('decoding', 'async')
    img.setAttribute('src', this.url)
    img.setAttribute('alt', this.alt)
    const control = document.createElement('button')
    control.type = 'button'
    control.className = IMAGE_CONTROL_CLASS
    control.contentEditable = 'false'
    control.title = 'Expand image'
    control.setAttribute('aria-label', 'Expand image')
    control.setAttribute('aria-expanded', 'false')
    const glyph = controlGlyph()
    control.append(glyph.svg)
    const wrapper = document.createElement('span')
    wrapper.className = IMAGE_WRAPPER_CLASS
    wrapper.append(img, control)
    let expanded = false
    control.addEventListener('mousedown', (event) => event.preventDefault())
    control.addEventListener('click', () => {
      expanded = !expanded
      if (expanded) wrapper.setAttribute(EXPANDED_ATTR, '')
      else wrapper.removeAttribute(EXPANDED_ATTR)
      control.setAttribute('aria-expanded', String(expanded))
      control.title = expanded ? 'Collapse image' : 'Expand image'
      control.setAttribute('aria-label', control.title)
      glyph.path.setAttribute('d', expanded ? GLYPH_COLLAPSE : GLYPH_EXPAND)
    })
    return wrapper
  }

  ignoreEvent(): boolean {
    return false
  }
}

/** The inline constructs whose markers hide while the caret is away from them:
 *  the construct's node name, and the mark node it wraps its content in. Bold,
 *  italic, strikethrough, and inline code read as their formatted result at
 *  rest, and show their symbols as soon as the caret is inside the span, so the
 *  source is what an edit changes. */
const INLINE_MARKS: Record<string, string> = {
  StrongEmphasis: 'EmphasisMark',
  Emphasis: 'EmphasisMark',
  Strikethrough: 'StrikethroughMark',
  InlineCode: 'CodeMark',
}

/** A table's parsed shape: the cells the syntax tree found, and the column
 *  alignment the delimiter row asks for. */ type ParsedTable = {
  header: string[]
  rows: string[][]
  align: (string | null)[]
}

/** A GFM table, rendered read-only while the caret is off it. The text is the
 *  table: putting the caret on it brings the pipes back, so a cell is edited as
 *  Markdown and the file keeps a pipe table.
 *
 *  It comes from a state field rather than the view plugin because it replaces
 *  line breaks, which CodeMirror only allows from a field (a plugin's
 *  decorations may not). The field stays cheap by recomputing only the lines an
 *  edit touched: see `tableField`. */
class TableWidget extends WidgetType {
  private readonly source: string
  private readonly table: ParsedTable
  private readonly framed: boolean

  constructor(source: string, table: ParsedTable, framed: boolean) {
    super()
    this.source = source
    this.table = table
    this.framed = framed
  }

  /** Compared by source and frame, so a change elsewhere in the document reuses
   *  this element instead of rebuilding the table (the keystroke budget), while
   *  a frame arriving or leaving still redraws it. */
  eq(other: TableWidget): boolean {
    return other.source === this.source && other.framed === this.framed
  }

  /** A table owns its lines, so it is a block widget: that is also what lets a
   *  state field replace the line breaks the table's ranges span. */
  get block(): boolean {
    return true
  }

  toDOM(): HTMLElement {
    const table = document.createElement('table')
    // The located block's frame rides on the table itself: a table's lines are
    // replaced by this widget, so there is no line element for the frame's line
    // decorations to land on (frame-the-located-block).
    if (this.framed) table.className = TABLE_FRAMED_CLASS
    const head = document.createElement('thead')
    head.append(tableRow('th', this.table.header, this.table.align))
    const body = document.createElement('tbody')
    for (const cells of this.table.rows) body.append(tableRow('td', cells, this.table.align))
    table.append(head, body)
    return table
  }

  ignoreEvent(): boolean {
    // A press is the editor's: it places the caret on the table, which brings
    // the source back so the cell can be edited.
    return false
  }
}

/** One rendered row; a cell's alignment comes from the delimiter row. */
function tableRow(tag: 'th' | 'td', cells: string[], align: (string | null)[]): HTMLElement {
  const element = document.createElement('tr')
  cells.forEach((cell, column) => {
    const node = document.createElement(tag)
    const alignment = align[column]
    if (alignment) node.style.textAlign = alignment
    node.innerHTML = renderInline(cell)
    element.append(node)
  })
  return element
}

/** The column alignment the delimiter row asks for, one entry per column. */
function alignment(delimiter: string): (string | null)[] {
  return delimiter
    .split('|')
    .map((cell) => cell.trim())
    .filter((cell) => cell !== '')
    .map((cell) =>
      /^:-+:$/.test(cell)
        ? 'center'
        : /^:-+$/.test(cell)
          ? 'left'
          : /^-+:$/.test(cell)
            ? 'right'
            : null,
    )
}

/** A table's cells and alignment, or null when the tree holds no header. */
function readTable(state: EditorState, table: SyntaxNode): ParsedTable | null {
  const header = table.getChild('TableHeader')
  if (!header) return null
  const delimiter = table.getChild('TableDelimiter')
  const cells = (line: SyntaxNode): string[] =>
    line.getChildren('TableCell').map((cell) => state.doc.sliceString(cell.from, cell.to))
  return {
    header: cells(header),
    rows: table.getChildren('TableRow').map(cells),
    align: delimiter ? alignment(state.doc.sliceString(delimiter.from, delimiter.to)) : [],
  }
}

/** A table the field knows about: its document range, whether the caret is
 *  showing its source, and whether the located block's frame encloses it. Kept
 *  as plain data so an update can carry the untouched entries forward without
 *  rebuilding anything per table. */
type TableEntry = { from: number; to: number; shown: boolean; framed: boolean }

/** The class a framed table widget carries; the pane's stylesheet draws it. */
const TABLE_FRAMED_CLASS = 'folio-table-framed'

/** The `Table` node starting at `from`, or null when the position no longer
 *  holds one (a mapped entry whose table the edit removed). */
function tableAt(state: EditorState, from: number): SyntaxNode | null {
  for (
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(from, 1);
    node;
    node = node.parent
  ) {
    if (node.name === 'Table') return node.from === from ? node : null
  }
  return null
}

/** The field's value: which tables exist, and the decorations for the ones
 *  whose source is hidden. */
type TableState = { entries: TableEntry[]; decorations: DecorationSet }

/** Replace decorations for the entries that are hiding their source. */
function tableRanges(state: EditorState, entries: TableEntry[]): ReturnType<Decoration['range']>[] {
  const ranges: ReturnType<Decoration['range']>[] = []
  for (const entry of entries) {
    if (entry.shown) continue
    const table = tableAt(state, entry.from)
    if (!table) continue
    const parsed = readTable(state, table)
    if (!parsed) continue
    ranges.push(
      Decoration.replace({
        widget: new TableWidget(state.doc.sliceString(entry.from, entry.to), parsed, entry.framed),
        block: true,
      }).range(entry.from, entry.to),
    )
  }
  return ranges
}

/** Which tables exist, and which of them show their source.
 *
 *  Recomputation is scoped to what changed. A document change re-reads only the
 *  tables on the edited lines (plus one each way, so a delimiter row arriving on
 *  the next line is seen and a table the edit removed is dropped); a selection
 *  change re-decides only the tables the caret moved between, and returns the
 *  same value when no table's reveal state flipped, so an ordinary keystroke
 *  rebuilds nothing. */
/** The located block's range as a transaction leaves it. The frame is owned by
 *  `highlightField`, so this reads that field's previous value and applies the
 *  same mapping: a table's frame stays in step with the text frame by
 *  construction, rather than by two fields agreeing about where a block is. */
function locatedRange(tr: Transaction): DocRange[] {
  return tr.startState.field(highlightField).ranges.map((range) => ({
    from: tr.changes.mapPos(range.from, -1),
    to: tr.changes.mapPos(range.to, 1),
  }))
}

/** The entries with their frame flag recomputed, and whether any flag moved
 *  (which is what makes a widget need redrawing). */
function withFrames(
  entries: TableEntry[],
  located: DocRange[],
): { entries: TableEntry[]; changed: TableEntry[] } {
  const changed: TableEntry[] = []
  const next = entries.map((entry) => {
    const framed = located.some((range) => overlaps(entry, range))
    if (framed === entry.framed) return entry
    const updated = { ...entry, framed }
    changed.push(updated)
    return updated
  })
  return { entries: next, changed }
}

const tableField = StateField.define<TableState>({
  // Created before anything is located: the frame arrives with a highlight
  // effect, which the update below answers.
  create: (state) => {
    const entries = tablesIn(state, 0, state.doc.length, state.selection.main.head, [])
    return { entries, decorations: Decoration.set(tableRanges(state, entries), true) }
  },

  update(value, tr) {
    const caret = tr.state.selection.main.head
    const effect = tr.effects.find((candidate) => candidate.is(setHighlight))
    const located = effect
      ? (effect.value ?? []).map((lines) => rangeOfLines(tr.state.doc, lines))
      : locatedRange(tr)

    if (!tr.docChanged) {
      const before = tr.startState.selection.main.head
      const flipped = value.entries.filter(
        (entry) => touches(entry, before) !== touches(entry, caret),
      )
      const frames = withFrames(value.entries, located)
      // Nothing the caret moved on or off, and no frame moved either: keep the
      // value's identity so an ordinary selection change rebuilds nothing.
      if (flipped.length === 0 && frames.changed.length === 0) return value
      const redraw = [...flipped, ...frames.changed.filter((entry) => !flipped.includes(entry))]
      return {
        entries: frames.entries.map((entry) =>
          flipped.includes(entry) ? { ...entry, shown: !touches(entry, caret) } : entry,
        ),
        decorations: value.decorations.update({
          filter: (from) => !redraw.some((entry) => entry.from === from),
          add: tableRanges(
            tr.state,
            redraw.filter((entry) => !touches(entry, caret)),
          ),
          sort: true,
        }),
      }
    }

    let from = tr.state.doc.length
    let to = 0
    tr.changes.iterChangedRanges((_fromA, _toA, fromB, toB) => {
      from = Math.min(from, fromB)
      to = Math.max(to, toB)
    })
    const region = widen(tr.state, from, to)
    const kept = value.entries
      .map((entry) => ({
        ...entry,
        from: tr.changes.mapPos(entry.from, -1),
        to: tr.changes.mapPos(entry.to, 1),
      }))
      .filter((entry) => entry.to <= region.from || entry.from >= region.to)
    const rebuilt = tablesIn(tr.state, region.from, region.to, caret, located)
    // A frame that moved on a table the edit did not touch still has to redraw.
    const frames = withFrames(kept, located)
    const redraw = frames.changed.filter((entry) => !entry.shown)
    return {
      entries: [...frames.entries, ...rebuilt].sort((a, b) => a.from - b.from),
      decorations: value.decorations.map(tr.changes).update({
        filter: (rangeFrom) => rangeFrom < region.from || rangeFrom >= region.to,
        add: [...tableRanges(tr.state, rebuilt), ...tableRanges(tr.state, redraw)],
        sort: true,
      }),
    }
  },

  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
})

/** Whether a caret position counts as "on" a replaced block: either edge
 *  included, so a press on the rendered block brings its source back. Shared by
 *  the table and the diagram, which are revealed by the same rule. */
function touches(entry: { from: number; to: number }, caret: number): boolean {
  return caret >= entry.from && caret <= entry.to
}

/** Whether a caret is *inside* a fence, which is what reveals a diagram's source.
 *  Stricter than the table's `touches`: a page has to be able to open on its own
 *  drawings, and a seeded caret sits at the document's start, which is the first
 *  fence when a page begins with one. The widget's own press moves the caret
 *  inside, so the edges do not need to count. */
function insideFence(entry: { from: number; to: number }, caret: number): boolean {
  return caret > entry.from && caret < entry.to
}

/** A line range widened by one line each way, clamped to the document. */
function widen(state: EditorState, from: number, to: number): { from: number; to: number } {
  const end = Math.min(Math.max(to, from), state.doc.length)
  const first = Math.max(1, state.doc.lineAt(Math.min(from, state.doc.length)).number - 1)
  const last = Math.min(state.doc.lines, state.doc.lineAt(end).number + 1)
  return { from: state.doc.line(first).from, to: state.doc.line(last).to }
}

/** Every table in `[from, to]`, with its current reveal state. */
function tablesIn(
  state: EditorState,
  from: number,
  to: number,
  caret: number,
  located: DocRange[],
): TableEntry[] {
  const entries: TableEntry[] = []
  syntaxTree(state).iterate({
    from,
    to,
    enter: (node) => {
      if (node.name !== 'Table') return
      entries.push({
        from: node.from,
        to: node.to,
        shown: caret >= node.from && caret <= node.to,
        framed: located.some((range) => overlaps(node, range)),
      })
    },
  })
  return entries
}

/** Whether two ranges touch. Adjacency is not overlap: a located block and the
 *  table after it are neighbours, not the same block. */
function overlaps(a: { from: number; to: number }, b: { from: number; to: number }): boolean {
  return a.from < b.to && a.to > b.from
}

/** The drawing runtime the pane supplies (add-mermaid-diagrams, design D10). A
 *  facet rather than a module variable, so the field reads the runtime the
 *  adapter installed for this view, and a view with none installs nothing —
 *  which is what the gate turns off. */
export const diagramRuntime = Facet.define<Diagrams | null, Diagrams | null>({
  combine: (values) => values[0] ?? null,
})

/** The class the drawn box carries; the app's stylesheet draws it, on both
 *  surfaces that show one (the pane and the deck). */
const DIAGRAM_CLASS = 'folio-diagram'

/** One size watch per diagram box, so the editor re-measures when a drawing
 *  fills the box it mounted. A block that grows behind the editor's back leaves
 *  its cached line positions wrong: a press below it resolves to the wrong
 *  document position, and the reference under the press never opens. */
const boxSizes = new WeakMap<HTMLElement, ResizeObserver>()

/** Everything a view needs to draw diagrams, in one unit: the runtime the boxes
 *  register with, and the field that installs them. It lives behind a
 *  compartment so the pane can turn drawings on for an editor that is already
 *  open — the experimental switch flips a prop, not the page (design D10). */
function diagramExtension(diagrams: Diagrams | null): Extension {
  return [diagramRuntime.of(diagrams), ...(diagrams ? [diagramField] : [])]
}

/** A fenced `mermaid` block shown as its drawing, while the selection is off it.
 *  A block widget like the table's, because it replaces its own line breaks and
 *  only a field may do that.
 *
 *  The drawing is not produced here: building a widget's DOM is synchronous and
 *  the engine is not, so the box registers with the runtime and is filled when
 *  the engine answers (design D2). That also keeps an unrelated edit free: the
 *  widget compares by source text, so CodeMirror reuses the drawn box. */
class DiagramWidget extends WidgetType {
  private readonly source: string
  private readonly code: string
  private readonly diagrams: Diagrams
  /** Where a press puts the caret: the first character of the fence's body, so
   *  the source shows with the caret where the user would want to type. */
  private readonly caret: number

  constructor(source: string, code: string, diagrams: Diagrams, caret: number) {
    super()
    this.source = source
    this.code = code
    this.diagrams = diagrams
    this.caret = caret
  }

  eq(other: DiagramWidget): boolean {
    return (
      other.source === this.source &&
      other.code === this.code &&
      other.diagrams === this.diagrams &&
      other.caret === this.caret
    )
  }

  /** A drawing owns its lines, like a table's rendered form. */
  get block(): boolean {
    return true
  }

  toDOM(): HTMLElement {
    const box = document.createElement('figure')
    box.className = DIAGRAM_CLASS
    box.dataset.state = 'waiting'
    this.diagrams.register(this.source, box, this.code)
    // Where a press on the drawing puts the caret. The adapter answers that
    // press from this attribute and claims it, because the fence is hidden only
    // while the caret is *inside* it: leaving the press to the editor's own
    // placement would land on the block's edge, which counts as outside, and a
    // page that opens on a diagram would need two presses to reveal it.
    box.dataset.caret = String(this.caret)
    // A drawing is filled in after this box is mounted, so the block grows with
    // the editor's measurements already taken. Ask for a measure when that
    // happens, or the lines below the drawing keep coordinates the editor no
    // longer agrees with — the reference a reader presses there never opens
    // (fix: a reference below a diagram still opens).
    if (typeof ResizeObserver !== 'undefined') {
      const watcher = new ResizeObserver(() => EditorView.findFromDOM(box)?.requestMeasure())
      watcher.observe(box)
      boxSizes.set(box, watcher)
    }
    return box
  }

  /** CodeMirror dropped the box: release the drawing with it, so what is held
   *  follows the screen rather than the page. */
  destroy(dom: HTMLElement): void {
    this.diagrams.unregister(dom)
    boxSizes.get(dom)?.disconnect()
    boxSizes.delete(dom)
  }

  ignoreEvent(): boolean {
    // The event is let through so the adapter's press handler sees it and can
    // claim it (a widget whose events are ignored never reaches that handler);
    // claiming it is what keeps the editor from placing the caret on the fence's
    // edge, a position the drawing still occupies.
    return false
  }
}

/** A fenced block that draws: the block's whole text (the cache key, and what the
 *  box shows when the drawing fails) and the body the engine draws. Null when the
 *  block draws nothing — the rule itself is the runtime's `isDiagram`, so the
 *  pane and the deck cannot disagree about what draws (spec: a mermaid fence
 *  renders as a diagram). */
function diagramSource(
  state: EditorState,
  fence: SyntaxNode,
): { source: string; code: string } | null {
  const info = fence.getChild('CodeInfo')
  const code = fence
    .getChildren('CodeText')
    .map((line) => state.doc.sliceString(line.from, line.to))
    .join('\n')
  if (!isDiagram(info ? state.doc.sliceString(info.from, info.to) : null, code)) return null
  return { source: state.doc.sliceString(fence.from, fence.to), code }
}

/** A diagram the field knows about: its document range, and whether the caret is
 *  showing its source. Plain data, so an update carries untouched entries
 *  forward without rebuilding anything per fence. */
type DiagramEntry = { from: number; to: number; shown: boolean }

/** The field's value: which fences draw, and the decorations for the ones whose
 *  source is hidden. */
type DiagramState = { entries: DiagramEntry[]; decorations: DecorationSet }

/** The `FencedCode` node starting at `from`, or null when the position no longer
 *  holds one (a mapped entry whose fence the edit removed). The innermost node at
 *  a fence's start is its opening mark, so the walk climbs to the block. */
function fenceAt(state: EditorState, from: number): SyntaxNode | null {
  for (
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(from, 1);
    node;
    node = node.parent
  ) {
    if (node.name === 'FencedCode') return node.from === from ? node : null
  }
  return null
}

/** Replace decorations for the fences that are drawing. */
function diagramRanges(state: EditorState, entries: DiagramEntry[]): Range<Decoration>[] {
  const range: Range<Decoration>[] = []
  const diagrams = state.facet(diagramRuntime)
  if (!diagrams) return range
  for (const entry of entries) {
    if (entry.shown) continue
    const fence = fenceAt(state, entry.from)
    const drawable = fence ? diagramSource(state, fence) : null
    if (!drawable) continue
    // A press lands on the fence's first body line: the opening mark's line holds
    // the info string, and typing there is not what a press means.
    const bodyStart = Math.min(state.doc.lineAt(entry.from).to + 1, entry.to - 1)
    range.push(
      Decoration.replace({
        widget: new DiagramWidget(drawable.source, drawable.code, diagrams, bodyStart),
        block: true,
      }).range(entry.from, entry.to),
    )
  }
  return range
}

/** Which fences draw, and which of them show their source. Recomputation is
 *  scoped the way the table field's is: a document change re-reads the lines the
 *  edit touched, and a selection change re-decides only the fences the caret
 *  moved between, returning the same value when nothing flipped so an ordinary
 *  keystroke rebuilds nothing. */
const diagramField = StateField.define<DiagramState>({
  create: (state) => {
    const entries = fencesIn(state, 0, state.doc.length, state.selection.main.head)
    return { entries, decorations: Decoration.set(diagramRanges(state, entries), true) }
  },

  update(value, tr) {
    const caret = tr.state.selection.main.head

    if (!tr.docChanged) {
      const before = tr.startState.selection.main.head
      const flipped = value.entries.filter(
        (entry) => insideFence(entry, before) !== insideFence(entry, caret),
      )
      // Nothing the caret moved on or off: keep the value's identity, so an
      // ordinary selection change rebuilds nothing.
      if (flipped.length === 0) return value
      const moved = new Set(flipped.map((entry) => entry.from))
      // The rebuilt entries carry the reveal state they flipped to; `diagramRanges`
      // reads `shown`, so passing the entries the flip produced is what makes the
      // widget come back when the caret leaves the fence.
      const next = value.entries.map((entry) =>
        moved.has(entry.from) ? { ...entry, shown: insideFence(entry, caret) } : entry,
      )
      return {
        entries: next,
        decorations: value.decorations.update({
          filter: (from) => !moved.has(from),
          add: diagramRanges(
            tr.state,
            next.filter((entry) => moved.has(entry.from) && !entry.shown),
          ),
          sort: true,
        }),
      }
    }

    let from = tr.state.doc.length
    let to = 0
    tr.changes.iterChangedRanges((_fromA, _toA, fromB, toB) => {
      from = Math.min(from, fromB)
      to = Math.max(to, toB)
    })
    const region = widen(tr.state, from, to)
    const kept = value.entries
      .map((entry) => ({
        ...entry,
        from: tr.changes.mapPos(entry.from, -1),
        to: tr.changes.mapPos(entry.to, 1),
      }))
      .filter((entry) => entry.to <= region.from || entry.from >= region.to)
    const rebuilt = fencesIn(tr.state, region.from, region.to, caret)
    return {
      entries: [...kept, ...rebuilt].sort((a, b) => a.from - b.from),
      decorations: value.decorations.map(tr.changes).update({
        filter: (rangeFrom) => rangeFrom < region.from || rangeFrom >= region.to,
        add: diagramRanges(tr.state, rebuilt),
        sort: true,
      }),
    }
  },

  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
})

/** Every drawable fence in `[from, to]`, with its current reveal state. Empty
 *  while no runtime is installed, so a gated-off view walks nothing. */
function fencesIn(state: EditorState, from: number, to: number, caret: number): DiagramEntry[] {
  const entries: DiagramEntry[] = []
  if (!state.facet(diagramRuntime)) return entries
  syntaxTree(state).iterate({
    from,
    to,
    enter: (node) => {
      if (node.name !== 'FencedCode') return
      if (diagramSource(state, node.node) === null) return
      entries.push({
        from: node.from,
        to: node.to,
        shown: insideFence(node, caret),
      })
    },
  })
  return entries
}

/** The decoration set for one document view, and the reference ranges it found
 *  (kept so a click is a lookup rather than a rescan). */
type Rendered = {
  decorations: DecorationSet
  atomic: DecorationSet
  refs: { from: number; to: number; target: string; kind: 'page' | 'board' }[]
}

/** The image reference's destination and alt text, or null when the text is not
 *  a plain image reference this widget can render. */
function imageReference(text: string): { url: string; alt: string } | null {
  // Both destination forms CommonMark allows: a bare destination (no spaces) and
  // an angle-bracketed one (which may hold spaces). A title, if any, is ignored:
  // it is not something the widget renders.
  const match = /^!\[([^\]]*)\]\(\s*(?:<([^>]*)>|([^)\s]*))\s*(?:"[^"]*"|'[^']*')?\s*\)$/.exec(text)
  if (!match) return null
  const url = match[2] ?? match[3] ?? ''
  if (url === '') return null
  return { url, alt: match[1] }
}

/** Whether a position sits inside something literal, where a reference is not a
 *  reference: code, or a link or image destination. A destination is a URL, not
 *  prose, so the `#section` of a fragment link is a fragment and never a page
 *  reference — in the previous editor a destination was a link attribute rather
 *  than text and was never scanned at all. */
function inLiteral(state: EditorState, pos: number, side: 1 | -1 = 1): boolean {
  for (
    // Side 1: a reference that starts exactly at a destination's first character
    // is still inside that destination, and the boundary would otherwise be read
    // as the token to its left. Completion reads side -1 instead: a caret past
    // the document's last character has no node ending there under side 1, so a
    // fence the user is typing into would not be seen.
    let node: ReturnType<typeof syntaxTree>['topNode'] | null = syntaxTree(state).resolveInner(
      pos,
      side,
    );
    node;
    node = node.parent
  ) {
    if (
      node.name === 'FencedCode' ||
      node.name === 'CodeBlock' ||
      node.name === 'InlineCode' ||
      node.name === 'URL'
    )
      return true
  }
  return false
}

/** The panel classes for one fenced block: every line of the block in
 *  `[first, last]` that the viewport also holds, with the padded/rounded roles
 *  on the block's own first and last line. Pure, so the viewport clamp is
 *  unit-testable without a browser: only the lines in view are decorated, and a
 *  role names the node's real edge, so a fence scrolled past its top shows no
 *  false edge. */
export function codePanelLines(
  doc: Text,
  from: number,
  to: number,
  visibleFirst: number,
  visibleLast: number,
): { number: number; classes: string[] }[] {
  const first = doc.lineAt(from).number
  const final = doc.lineAt(to).number
  const lines: { number: number; classes: string[] }[] = []
  for (
    let number = Math.max(first, visibleFirst);
    number <= Math.min(final, visibleLast);
    number += 1
  ) {
    const classes = [CODE_PANEL_CLASS]
    if (number === first) classes.push(CODE_PANEL_FIRST_CLASS)
    if (number === final) classes.push(CODE_PANEL_LAST_CLASS)
    lines.push({ number, classes })
  }
  return lines
}

/** Build the decoration set for the visible region only. */
function render(view: EditorView): Rendered {
  const marks: { from: number; to: number; decoration: Decoration }[] = []
  const atomic: { from: number; to: number; decoration: Decoration }[] = []
  const refs: Rendered['refs'] = []
  const { state } = view
  const selection = state.selection.main
  const tree = syntaxTree(state)

  /** The two ranges a link hides at rest, or null when it is not safe to hide
   *  them: the opening mark, and everything from the closing mark on. The
   *  closing mark is found by name, because in `[![alt](img.png)](dest)` the
   *  node's second child is the image rather than the `]`. */
  const linkMarks = (node: SyntaxNode): { open: DocRange; tail: DocRange } | null => {
    const marks: SyntaxNode[] = []
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.name === 'LinkMark') marks.push(child)
    }
    const open = marks[0]
    if (!open) return null
    const closing =
      marks.find((mark) => state.doc.sliceString(mark.from, mark.to).startsWith(']')) ??
      // An autolink has no bracket pair: `<' then the URL then `>`.
      (node.name === 'Autolink' ? marks[marks.length - 1] : undefined)
    if (!closing || closing.from <= open.to) return null
    // Nothing to show if the label is empty: an invisible link can be neither
    // clicked nor found.
    if (state.doc.sliceString(open.to, closing.from).trim() === '') return null
    return { open, tail: { from: closing.from, to: node.to } }
  }

  /** Hide a range, if it is within one line: a view plugin's decorations may not
   *  replace a line break. */
  const hideRange = (range: DocRange): void => {
    if (range.to <= range.from) return
    if (state.doc.lineAt(range.from).number !== state.doc.lineAt(range.to).number) return
    hideMarker(range)
  }

  /** Drop a marker from the rendered text, and make it atomic so the caret
   *  steps over it instead of landing inside it. A marker spans no line break,
   *  which is what lets a view plugin hide it. */
  const hideMarker = (marker: DocRange): void => {
    if (marker.to <= marker.from) return
    const decoration = Decoration.replace({})
    marks.push({ from: marker.from, to: marker.to, decoration })
    atomic.push({ from: marker.from, to: marker.to, decoration: Decoration.replace({}) })
  }

  // Images: a replace decoration over the whole reference, skipped while the
  // caret is inside it so the source can be edited.
  for (const { from, to } of view.visibleRanges) {
    tree.iterate({
      from,
      to,
      enter: (node) => {
        if (node.name !== 'Image') return
        const start = node.from
        const end = node.to
        // Reveal the source only when the caret is inside the reference. A
        // caret at either edge renders the image, so a page that starts with an
        // image shows the image rather than the source it happens to sit on.
        const caret = selection.head
        if (caret > start && caret < end) return
        const parsed = imageReference(state.doc.sliceString(start, end))
        if (!parsed) return
        // A destination that is not a vault path (a remote URL, a `data:` URL,
        // or one with surrounding space) stays as its visible Markdown source:
        // no image element, no request.
        if (!isVaultImageDestination(parsed.url)) return
        marks.push({
          from: start,
          to: end,
          decoration: Decoration.replace({ widget: new ImageWidget(parsed.url, parsed.alt) }),
        })
        atomic.push({ from: start, to: end, decoration: Decoration.replace({}) })
      },
    })
  }

  // References: the app's own scanner over the visible lines, so the two
  // lexical forms are exactly the ones `src/vault/parse.ts` defines (ADR-0012).
  const seen = new Set<number>()
  for (const { from, to } of view.visibleRanges) {
    const first = state.doc.lineAt(from).number
    const last = state.doc.lineAt(to).number
    for (let number = first; number <= last; number++) {
      const line = state.doc.line(number)
      for (const ref of findReferenceRanges(line.text)) {
        const start = line.from + ref.from
        if (seen.has(start) || inLiteral(state, start)) continue
        seen.add(start)
        marks.push({
          from: start,
          to: line.from + ref.to,
          // The chip carries its own target, the way a table cell's does: a press
          // on it is then answered from the DOM instead of from a document
          // position, so a chip is clickable whatever the editor's cached line
          // measurements say (fix: a reference below a diagram still opens).
          decoration: Decoration.mark({
            class: REFERENCE_CLASS,
            attributes: { 'data-ref-target': ref.target, 'data-ref-kind': ref.kind },
          }),
        })
        refs.push({
          from: start,
          to: line.from + ref.to,
          target: ref.target,
          kind: ref.kind as 'page' | 'board',
        })
      }
    }
  }

  // The document's own syntax. Emphasis, strong, strikethrough, and inline code
  // hide their markers while the caret is away from them, so prose reads as
  // prose; everything else keeps its markers, dimmed.
  const last = view.visibleRanges[view.visibleRanges.length - 1]
  const visibleFrom = view.visibleRanges[0]?.from ?? 0
  const visibleTo = last?.to ?? state.doc.length
  const visibleFirst = state.doc.lineAt(visibleFrom).number
  const visibleLast = state.doc.lineAt(visibleTo).number
  tree.iterate({
    from: visibleFrom,
    to: visibleTo,
    enter: (node) => {
      const name = node.name

      // A GFM task item's marker reads as a checkbox, and only where the grammar
      // reads one: inside a list item, followed by whitespace. The box is
      // atomic, so the caret steps over it and typing never lands inside `[x]`.
      if (name === 'TaskMarker') {
        const checked = state.doc.sliceString(node.from, node.to) !== '[ ]'
        marks.push({
          from: node.from,
          to: node.to,
          decoration: Decoration.replace({ widget: new TaskCheckboxWidget(checked) }),
        })
        atomic.push({ from: node.from, to: node.to, decoration: Decoration.replace({}) })
        return
      }

      // A fenced block reads as a full-width panel: every line gets the panel's
      // fill across the line box, and the block's own ends get the padded,
      // rounded roles. The lines are clamped to the viewport, so the work scales
      // with what is on screen, not with the document (AGENTS.md budget).
      if (name === 'FencedCode' || name === 'CodeBlock') {
        for (const { number, classes } of codePanelLines(
          state.doc,
          node.from,
          node.to,
          visibleFirst,
          visibleLast,
        )) {
          const line = state.doc.line(number)
          marks.push({
            from: line.from,
            to: line.from,
            decoration: Decoration.line({ class: classes.join(' ') }),
          })
        }
        marks.push({
          from: node.from,
          to: node.to,
          decoration: Decoration.mark({ class: FENCE_CLASS }),
        })
        return
      }

      const markName = INLINE_MARKS[name]
      // A link reads as its own text: the opening mark and the tail from the
      // closing mark on are hidden, which leaves the label in the link style the
      // theme already gives it (DESIGN.md's one link behavior: brand ink, no
      // underline). The reveal rule is the inline runs' rule.
      //
      // Only a link that carries a destination counts. Brackets alone parse as a
      // shortcut reference link, so `[[Page]]` and Folio's own `#[[Page]]` would
      // otherwise lose their brackets and read as links: the first is not a link
      // at all (ADR-0012: unsupported conventions render as text) and the second
      // is the reference chip's, which the scan above already claimed.
      if ((name === 'Link' || name === 'Autolink') && node.node.getChild('URL')) {
        if (selection.from <= node.to && selection.to >= node.from) return
        const marks = linkMarks(node.node)
        if (!marks) return
        hideRange(marks.open)
        hideRange(marks.tail)
        return
      }

      if (markName) {
        const first = node.node.firstChild
        const lastChild = node.node.lastChild
        if (!first || !lastChild || first === lastChild || first.name !== markName) return
        // The selection touching the span means it is being edited, so its
        // symbols come back; otherwise they are syntax the user is not looking
        // at. A marker is a couple of characters, so hiding never spans a line
        // (which a plugin's decorations may not do).
        if (selection.from <= node.to && selection.to >= node.from) return
        hideMarker(first)
        if (lastChild.name === markName) hideMarker(lastChild)
        return
      }

      const decoration =
        name.startsWith('ATXHeading') || name.startsWith('SetextHeading')
          ? Decoration.mark({ class: HEADING_CLASS })
          : name === 'URL' &&
              node.node.parent?.name !== 'Link' &&
              node.node.parent?.name !== 'Image'
            ? // A URL outside a link is a bare URL: the text reads as a link. One
              // inside a link keeps the muted ink its destination has today.
              Decoration.mark({ class: URL_CLASS })
            : name === 'Blockquote'
              ? Decoration.mark({ class: QUOTE_CLASS })
              : name === 'HeaderMark' || name === 'QuoteMark'
                ? Decoration.mark({ class: MARKER_CLASS })
                : null
      if (!decoration) return
      marks.push({ from: node.from, to: node.to, decoration })
    },
  })

  const sorted = marks.sort((a, b) => a.from - b.from || a.to - b.to)
  const sortedAtomic = atomic.sort((a, b) => a.from - b.from || a.to - b.to)
  return {
    decorations: Decoration.set(
      sorted.map((mark) => mark.decoration.range(mark.from, mark.to)),
      true,
    ),
    atomic: Decoration.set(
      sortedAtomic.map((mark) => mark.decoration.range(mark.from, mark.to)),
      true,
    ),
    refs,
  }
}

/** The live-preview plugin: recomputes on a document change, a selection change
 *  (so an image's source reappears when the caret enters it), or a new viewport. */
const livePreview = ViewPlugin.fromClass(
  class {
    rendered: Rendered
    constructor(view: EditorView) {
      this.rendered = render(view)
    }

    update(update: ViewUpdate): void {
      if (update.docChanged || update.selectionSet || update.viewportChanged) {
        this.rendered = render(update.view)
      }
    }
  },
  {
    decorations: (plugin) => plugin.rendered.decorations,
    provide: (plugin) =>
      EditorView.atomicRanges.of((view) => view.plugin(plugin)?.rendered.atomic ?? Decoration.none),
  },
)

/** The Folio palette over the document's syntax (DESIGN.md tokens). Code tokens
 *  come from the shared mapping (`codeHighlight`), so a fence on this surface and
 *  a block in the component's embedded editor colour alike; the rest is prose. */
const folioHighlight = HighlightStyle.define([
  { tag: tags.heading, color: '#1B365D', fontWeight: '600' },
  { tag: tags.strong, color: '#141413', fontWeight: '600' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: tags.monospace, background: '#f0eee6', color: '#3d3d3a', borderRadius: '3px' },
  { tag: tags.contentSeparator, color: '#141413', fontWeight: '600' },
  { tag: tags.link, color: '#1B365D' },
  { tag: tags.url, color: '#6b6a64' },
  { tag: tags.processingInstruction, color: '#6b6a64' },
  ...codeHighlightStyles,
])

const folioTheme = EditorView.theme({
  '&': { fontSize: '15px', color: '#141413', backgroundColor: 'transparent' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    fontFamily: 'inherit',
    lineHeight: '1.6',
    overflow: 'visible',
  },
  '.cm-content': { padding: '0', caretColor: '#141413' },
  '.cm-line': { padding: '0' },
  '.cm-cursor': { borderLeftColor: '#141413' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: '#dcdbd2' },
  // The selection is lifted above the text and multiplied into it. CodeMirror
  // paints it into a layer behind the content by default, where an opaque fill
  // over the text — a code block's panel, an inline code pill — hides it, so a
  // drag across code showed no selection at all. Above the text the tint reads
  // over every surface, and the multiply keeps the ink legible under it. The
  // layer carries its own inline depth, which only `!important` outranks.
  // Being above the text, the layer must stay inert to the pointer: otherwise
  // a press inside a selection lands on its rectangle instead of the content
  // and the old selection can never be replaced.
  '.cm-selectionLayer': {
    zIndex: '2 !important',
    mixBlendMode: 'multiply',
    pointerEvents: 'none',
  },
  '.folio-cm-heading': { fontSize: '1.15em', letterSpacing: '-0.01em' },
  '.folio-cm-url': { color: '#1B365D' }, // --brand: a bare URL reads as a link
  '.folio-cm-marker': { color: '#a8a7a0' },
  // The code block's panel (DESIGN.md — Code): a full-width fill in the app's
  // code surface, the same --inline-code-bg that the code text's own monospace
  // pill uses, so the two are one surface and no narrower background shows
  // behind the text. Padded and rounded at the block's ends, no border. The hex
  // mirrors --inline-code-bg, which a CodeMirror theme cannot import; the two
  // must not drift (the same rule `codeHighlight` states).
  '.folio-cm-fence': { color: '#3d3d3a' },
  '.folio-cm-code': { background: '#f0eee6', paddingLeft: '12px', paddingRight: '12px' },
  '.folio-cm-code-first': { paddingTop: '8px', borderRadius: '8px 8px 0 0' },
  '.folio-cm-code-last': { paddingBottom: '8px', borderRadius: '0 0 8px 8px' },
  '.folio-cm-quote': { color: '#6b6a64' },
})

/** The completion source, reading the app's pools through the seam and writing
 *  the two canonical token forms (ADR-0012). A file's destination is escaped
 *  with `markdownDestination`, which is what makes the written text a link at
 *  all: micromark ends a destination at the space.
 *
 *  Every result sets `filter: false`: the app's pools already rank and cap the
 *  rows, and CodeMirror's default filter would match its pattern (`#rea`, the
 *  replace range that starts at the sigil) against the labels, dropping every
 *  row and opening no popup. Turning the second pass off keeps the app's order.
 *  Code and link destinations never complete, matching the badge rule that no
 *  reference renders inside code. */
export function completionSource(sources: SuggestionSources) {
  return (context: CompletionContext): CompletionResult | null => {
    const { state, pos } = context
    const line = state.doc.lineAt(pos)
    const before = state.doc.sliceString(line.from, pos)
    const after = state.doc.sliceString(pos, line.to)

    const boards = boardReferenceTrigger(before, after)
    const pages = boards ? null : referenceTrigger(before, after)
    const destination = boards || pages ? null : linkDestinationTrigger(before, after)
    // Nothing is being typed: the common keystroke pays nothing, including the
    // syntax lookup below.
    if (!boards && !pages && !destination) return null
    if (inLiteral(state, pos, -1)) return null

    if (boards && sources.boards) {
      const options = sources.boards(boards.query).map((suggestion) => ({
        label: suggestion.name,
        apply: boardToken(suggestion.name, boards.kind),
      }))
      if (options.length === 0) return null
      return { from: pos - boards.text.length, to: pos, options, filter: false }
    }

    if (pages) {
      const options = sources.pages(pages.query).map((suggestion) => ({
        label: suggestion.name,
        apply: referenceToken(suggestion.name, pages.kind),
      }))
      if (options.length === 0) return null
      return { from: pos - pages.text.length, to: pos, options, filter: false }
    }

    if (destination) {
      const options = sources.files(destination.text, destination.image).map((suggestion) => ({
        label: suggestion.name,
        apply: markdownDestination(suggestion.path),
      }))
      if (options.length === 0) return null
      return { from: pos - destination.text.length, to: pos, options, filter: false }
    }

    return null
  }
}

/** The link node under a document position, or null. */
function linkAt(view: EditorView, pos: number): string | null {
  const text = (node: { from: number; to: number }): string =>
    view.state.doc.sliceString(node.from, node.to)
  for (
    let node: ReturnType<typeof syntaxTree>['topNode'] | null = syntaxTree(view.state).resolveInner(
      pos,
    );
    node;
    node = node.parent
  ) {
    const child = node.name === 'Link' || node.name === 'Image' ? node.getChild('URL') : null
    const url = node.name === 'URL' ? text(node) : child ? text(child) : null
    if (url === null) continue
    return url.startsWith('#') ? null : url
  }
  return null
}

export class CodeMirrorAdapter implements EditorAdapter {
  private view: EditorView | null = null
  private changeListener: ((markdown: string) => void) | null = null
  private renderListener: (() => void) | null = null
  private referenceClickListener: ((target: string, kind: 'page' | 'board') => void) | null = null
  private boardLinkListener: ((path: string) => void) | null = null
  /** The spreadsheet link handler (open-spreadsheets-in-app): null when no
   *  handler is attached, so spreadsheet links keep the download path. */
  private sheetLinkListener: ((path: string) => void) | null = null
  /** The HTML file link handler (open-html-files-in-app): null when no handler
   *  is attached, so HTML links keep the download path. */
  private htmlLinkListener: ((path: string) => void) | null = null
  private assetReader: ((path: string) => Promise<Blob>) | null = null
  /** The drawing runtime the pane supplies (add-mermaid-diagrams). Null until it
   *  does, which leaves the diagram field out of the view entirely. */
  private diagrams: Diagrams | null = null
  /** Where that runtime and its field sit, so the pane can turn drawings on for
   *  an editor that is already mounted. */
  private readonly diagramCompartment = new Compartment()
  private sources: SuggestionSources = { pages: () => [], files: () => [] }
  /** The text a `setContent` seeded, so its echo is not reported as an edit. */
  private seed: string | null = null

  async mount(el: HTMLElement): Promise<void> {
    const extensions: Extension[] = [
      highlightSpecialChars(),
      drawSelection(),
      dropCursor(),
      history(),
      EditorView.lineWrapping,
      keymap.of([
        // Mod+Enter is the reference chord. The first entry opens the reference
        // the caret is in; the second claims the chord when there is none, so
        // the editor's default for it (insert a blank line, which would split a
        // paragraph with no sign of why) cannot act. The sheet lists the chord
        // for one action, and that action is a no-op when there is nothing to
        // open.
        { key: 'Mod-Enter', run: (view) => this.openReferenceAtCaret(view) },
        { key: 'Mod-Enter', run: () => true },
        ...defaultKeymap,
        ...historyKeymap,
        ...completionKeymap,
        indentWithTab,
      ]),
      markdown({ base: markdownLanguage, codeLanguages: languages }),
      syntaxHighlighting(folioHighlight),
      livePreview,
      tableField,
      // The diagram field exists only where a runtime was supplied, so a gated-off
      // view carries neither the field nor a fence rendering (design D10). It
      // rides in a compartment, so supplying one later reconfigures this view
      // instead of requiring the page to be reopened.
      this.diagramCompartment.of(diagramExtension(this.diagrams)),
      highlightField,
      autocompletion({ override: [completionSource(this.sources)] }),
      folioTheme,
      EditorView.updateListener.of((update) => {
        // The rendered DOM changed (a new document, selection, or viewport), so
        // the pane re-registers images the editor mounted or dropped: CodeMirror
        // creates an image widget's element only when it scrolls into view or
        // the caret leaves its reference, and both happen with no document
        // change (render-vault-images, ADR-0028). The condition mirrors the
        // live-preview plugin's own re-render triggers.
        if (update.docChanged || update.selectionSet || update.viewportChanged)
          this.renderListener?.()
        if (!update.docChanged) return
        const text = update.state.doc.toString()
        if (this.seed !== null) {
          const echo = this.seed
          this.seed = null
          if (text === echo) return
        }
        this.changeListener?.(text)
      }),
      EditorView.domEventHandlers({
        // A drop carrying files belongs to the pane, which copies each file
        // into the vault and writes its link at the drop point
        // (attach-pasted-files). CodeMirror's own drop handler reads every
        // dropped file as text and inserts its contents, so a dropped
        // certificate landed in the page beside its link. A handler returning
        // true runs before the built-in one and claims the event for the
        // pane, which still sees it: preventDefault does not stop bubbling.
        // A drop with no files (selected text, a sidebar row) is left alone.
        drop: (event) => (event.dataTransfer?.files.length ?? 0) > 0,
        mousedown: (event, view) => this.handleClick(event, view),
      }),
    ]
    this.view = new EditorView({ state: EditorState.create({ doc: '', extensions }), parent: el })
  }

  async destroy(): Promise<void> {
    this.view?.destroy()
    this.view = null
  }

  focus(): void {
    this.view?.focus()
  }

  async setContent(markdown: string): Promise<void> {
    const view = this.view
    if (!view) return
    this.seed = markdown
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: markdown },
      selection: { anchor: 0 },
    })
  }

  insertMarkdown(markdown: string, point?: DropPoint): void {
    const view = this.view
    if (!view) return
    let at = view.state.selection.main.head
    if (point) {
      const resolved = view.posAtCoords({ x: point.left, y: point.top })
      if (resolved !== null) at = resolved
    }
    view.dispatch({
      changes: { from: at, insert: markdown },
      selection: { anchor: at + markdown.length },
      scrollIntoView: true,
    })
  }

  /** Append at the document's end as a new block (release-reminders): a newline
   *  is added first when the document does not already end one, so the inserted
   *  text never glues itself onto the last line. The caret and the scroll
   *  position stay where they were: opening a day must not move the reader, so
   *  this is the one insert that never claims the selection. */
  appendMarkdown(markdown: string): void {
    const view = this.view
    if (!view) return
    const end = view.state.doc.length
    const prefix = end > 0 && view.state.doc.lineAt(end).length > 0 ? '\n' : ''
    view.dispatch({ changes: { from: end, insert: prefix + markdown } })
  }

  /** Frame each of `blocks` and scroll the first one's first line into view; an
   *  empty list clears the frames. A frame covers the whole block, not its first
   *  line, and it stays until a later request replaces it: no timer, and no
   *  clearing on an edit (page-editing: the mark is not cleared by a document
   *  change). An index the document does not hold contributes no frame. */
  highlightBlocks(blocks: number[]): void {
    const view = this.view
    if (!view) return
    const text = view.state.doc.toString()
    const lines: { from: number; to: number }[] = []
    for (const block of blocks) {
      const range = blockLineRange(text, block)
      if (range !== null) lines.push(range)
    }
    view.dispatch({ effects: setHighlight.of(lines) })
    const first = lines[0]
    if (!first) return
    const line = view.state.doc.line(Math.min(first.from, view.state.doc.lines))
    view.dispatch({ effects: EditorView.scrollIntoView(line.from, { y: 'center' }) })
  }

  staticBlocks(): StaticBlock[] {
    const text = this.view?.state.doc.toString() ?? ''
    if (text.trim() === '') return []
    const lines = text.split('\n')
    const anchors = blockStartLines(text)
    return anchors.map((start, i) => {
      const end = (anchors[i + 1] ?? lines.length + 1) - 1
      const body = lines
        .slice(start - 1, end)
        .join('\n')
        .trimEnd()
      return { type: blockType(body), html: renderBlock(body) }
    })
  }

  onChange(listener: (markdown: string) => void): void {
    this.changeListener = listener
  }

  onRender(listener: () => void): void {
    this.renderListener = listener
  }

  onReferenceClick(listener: (target: string, kind: 'page' | 'board') => void): void {
    this.referenceClickListener = listener
  }

  onBoardLink(listener: (path: string) => void): void {
    this.boardLinkListener = listener
  }

  onSheetLink(listener: ((path: string) => void) | null): void {
    this.sheetLinkListener = listener
  }

  onHtmlLink(listener: ((path: string) => void) | null): void {
    this.htmlLinkListener = listener
  }

  setAssetReader(reader: (path: string) => Promise<Blob>): void {
    this.assetReader = reader
  }

  setDiagrams(diagrams: Diagrams | null): void {
    if (diagrams === this.diagrams) return
    this.diagrams = diagrams
    // A mounted view takes the change now: the switch that turns diagrams on is
    // a preference, not a navigation, so the open page must not need reopening.
    this.view?.dispatch({
      effects: this.diagramCompartment.reconfigure(diagramExtension(diagrams)),
    })
  }

  setSuggestionSource(sources: SuggestionSources): void {
    this.sources = sources
  }

  applyChord(chord: string): boolean {
    const view = this.view
    if (!view) return false
    if (!view.hasFocus) view.focus()
    const event = new KeyboardEvent('keydown', chordToKeyEventInit(chord))
    view.contentDOM.dispatchEvent(event)
    return event.defaultPrevented
  }

  /** A press on a chip inside a rendered table opens its target; a press on a
   *  link or a URL opens that only with the platform modifier, because a plain
   *  press belongs to the editor (page-editing: a plain click places the caret
   *  and opens nothing). A reference chip is the exception: it opens on a plain
   *  press. */
  private handleClick(event: MouseEvent, view: EditorView): boolean {
    if (event.button !== 0) return false
    const opens = event.ctrlKey || event.metaKey

    // A widget's own elements are inside the editor's DOM but not in its
    // document, so they are read from the event target.
    if (event.target instanceof Element) {
      // A press on a drawing opens the fence's source. Claimed here (a true
      // return stops the editor's own press handling), so the caret lands where
      // the reveal rule counts as inside the fence: the first press on a
      // diagram, even one a page opened on, shows its source.
      const drawing = event.target.closest<HTMLElement>(`.${DIAGRAM_CLASS}[data-caret]`)
      if (drawing) {
        const at = Number(drawing.dataset.caret)
        event.preventDefault()
        if (Number.isFinite(at)) view.dispatch({ selection: { anchor: at } })
        view.focus()
        return true
      }
      const chip = event.target.closest(`.${REFERENCE_CLASS}[data-ref-target]`)
      if (chip) {
        event.preventDefault()
        const kind = chip.getAttribute('data-ref-kind') === 'board' ? 'board' : 'page'
        this.referenceClickListener?.(chip.getAttribute('data-ref-target') ?? '', kind)
        return true
      }
      const anchor = event.target.closest('a[href]')
      if (anchor) {
        // Never let a real anchor navigate the app away, whether or not the
        // press opens: a plain press falls through so the caret lands on the
        // table and its source comes back.
        event.preventDefault()
        if (!opens) return false
        this.openDestination(anchor.getAttribute('data-href') ?? '')
        return true
      }
    }

    const pos = view.posAtCoords({ x: event.clientX, y: event.clientY })
    if (pos === null) return false

    // The end is excluded. A press past a line's last character resolves onto
    // that line's end, so an end-inclusive range would open a reference that
    // ends its line from the blank space beside it. A press on the badge's last
    // character still opens, because that press lands on the chip's own element
    // and is answered above.
    const ref = view.plugin(livePreview)?.rendered.refs.find((r) => pos >= r.from && pos < r.to)
    if (ref) {
      event.preventDefault()
      this.referenceClickListener?.(ref.target, ref.kind)
      return true
    }

    if (!opens) return false
    const href = linkAt(view, pos)
    if (href === null) return false
    event.preventDefault()
    this.openDestination(href)
    return true
  }

  /** `Mod+Enter` with the caret inside a reference opens it (page-editing: the
   *  editor opens a reference's target, and the shortcut is in the reference).
   *  Anything else leaves the chord to the editor. */
  private openReferenceAtCaret(view: EditorView): boolean {
    const pos = view.state.selection.main.head
    const ref = view.plugin(livePreview)?.rendered.refs.find((r) => pos >= r.from && pos <= r.to)
    if (!ref) return false
    this.referenceClickListener?.(ref.target, ref.kind)
    return true
  }

  /** A link's destination. The policy is the vault layer's, not this adapter's
   *  (ADR-0010): `vaultTarget` decides whether the target is a vault path at all
   *  and decodes it, `isBoardTarget` sends a board to the board view,
   *  `isSheetTarget` sends a spreadsheet to the sheet view while the app has
   *  supplied a handler (open-spreadsheets-in-app), `isHtmlTarget` sends an HTML
   *  file to the HTML view while the app has supplied a handler
   *  (open-html-files-in-app), and `openVaultTarget` reads
   *  the file and chooses a window for a type the browser shows from a download
   *  for the rest. Everything else goes through `openExternal`, which opens only
   *  a URL carrying a scheme the browser can open - so a fragment, an absolute
   *  path, or a relative one opens nothing. */
  private openDestination(href: string): void {
    const path = vaultTarget(href)
    if (path === null) {
      openExternal(href)
      return
    }
    if (isBoardTarget(path)) {
      this.boardLinkListener?.(path)
      return
    }
    if (isSheetTarget(path) && this.sheetLinkListener) {
      this.sheetLinkListener(path)
      return
    }
    if (isHtmlTarget(path) && this.htmlLinkListener) {
      this.htmlLinkListener(path)
      return
    }
    const reader = this.assetReader
    if (!reader) return
    void openVaultTarget(href, reader)
  }
}
