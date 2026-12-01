// In-memory vault index (ADR-0004, amended by this change): scans a
// VaultStorage into a disposable Graph and refreshes it incrementally.
// Pages are keyed by vault-relative path (design D1); references resolve
// case-insensitively through a name map (ADR-0012).

import type { Page } from '../page'
import { journalDayName, journalDayPath } from './dates'
import { baseName } from './link'
import { parseAssetPaths, parseBoardRefs, parseLinks, type BoardRef, type Link } from './parse'
import { parseReminders, renderReminders, type ReminderRule } from './reminders'
import type { VaultStorage } from './storage'
import { withTrailingBlankLine } from './trailing'

export { journalDate, journalDayName, journalDayPath, localDayString } from './dates'
export type { Recurrence, ReminderRule } from './reminders'

export type IndexPage = Page & {
  links: Link[]
  /** Vault-relative paths this page's Markdown links and images name, in order
   *  and deduped (add-asset-navigation, design D1). Candidates: whether the
   *  file exists is the folder's answer, checked against `Graph.files` where
   *  the rows are built. */
  assets: string[]
  /** Board references this page's Markdown writes, in order and deduped
   *  (add-whiteboards, design D9). */
  boards: BoardRef[]
  lastModified: number
}

export type Graph = {
  /** Pages keyed by vault-relative path (design D1). */
  pages: Map<string, IndexPage>
  /** Lowercased page name -> path; first-by-path wins case collisions. */
  byName: Map<string, string>
  /** Lowercased target name -> referring paths; self-references excluded. */
  backlinks: Map<string, string[]>
  /** Every non-hidden file path in the vault, from the same listing the pages
   *  came from (design D2). It is what a page's asset references are matched
   *  against, so a file deleted outside the app drops out on the next scan
   *  while the page that named it is still carried over unchanged. */
  files: Set<string>
  /** The vault's `assets/` files, path-ordered: the sidebar's Assets listing. */
  assets: string[]
  /** The vault's `boards/` files, path-ordered: the sidebar's Boards listing
   *  (add-whiteboards, design D1/D9). */
  boards: string[]
  /** Lowercased board name -> path; first-by-path wins case collisions, like
   *  `byName` for pages. */
  boardsByName: Map<string, string>
  /** Lowercased board path -> referring page paths, in scan order. A board is
   *  referenced only by its `#!` token (add-whiteboards, design D9). */
  boardReferrers: Map<string, string[]>
}

/** The vault's hidden pin meta file (design D1): an ordered list of page
 *  paths, most recently pinned first. Its dot-directory keeps it out of the
 *  page index and search (isPagePath excludes hidden segments). */
const PINS_PATH = '.folio/pins.md'

/** The vault's hidden reminder-rule meta file (add-reminders, ADR-0031): one
 *  `- <recurrence> <anchor> <reference>` line per rule. Its dot-directory keeps
 *  it out of the page index and search, like the pins file. */
const REMINDERS_PATH = '.folio/reminders.md'

/** A built index plus the mtime snapshot it was derived from (design D3). */
export type VaultIndex = {
  graph: Graph
  /** path -> lastModified at scan time, for the next diff. */
  snapshot: Map<string, number>
  /** Ordered pinned page paths from the meta file, most recently pinned first. */
  pins: string[]
  /** The reminder rules from the meta file, in file order (add-reminders). */
  reminders: ReminderRule[]
}

/** An index with no pages, for a write that still has to reach its file after
 *  its folder stopped being the indexed one (a pending flush at a folder
 *  switch). The write takes its content from its arguments, so the base only
 *  shapes a result nothing publishes. */
export function emptyIndex(): VaultIndex {
  return { graph: fold(new Map(), new Set()), snapshot: new Map(), pins: [], reminders: [] }
}

/** How many pages the scan keeps in flight at once (design: open cost).
 *  Each stat/read is one asynchronous round trip to the file process, so the
 *  scan used to cost the sum of every hop in the vault; fanning them out makes
 *  it the longest chain instead. Bounded because the calls are independent but
 *  the browser's file process is one resource, and every page is resident in
 *  memory anyway. Results are re-folded in path order, so the page map, and the
 *  backlink order derived from it, are unchanged. */
export const SCAN_CONCURRENCY = 16

const pinsOf = (index: VaultIndex): string[] => index.pins
const remindersOf = (index: VaultIndex): ReminderRule[] => index.reminders

/** Full or incremental scan (design D3): with `previous` given, only files
 *  whose mtime moved are re-read; unchanged pages carry over. */
export async function buildIndex(
  storage: VaultStorage,
  previous?: VaultIndex,
): Promise<VaultIndex> {
  const paths = (await storage.list('')).sort()
  const files = new Set(paths.filter((path) => !hasHiddenSegment(path)))
  const snapshot = new Map<string, number>()
  const pages = new Map<string, IndexPage>()
  const scanned = await mapLimit(paths.filter(isPagePath), SCAN_CONCURRENCY, (path) =>
    scanPage(storage, path, previous),
  )
  for (const scannedPage of scanned) {
    if (scannedPage === null) continue
    const { path, lastModified, page } = scannedPage
    snapshot.set(path, lastModified)
    pages.set(path, page)
  }
  const pins = await readMetaFile(storage, PINS_PATH, previous, snapshot, pinsOf, [], parsePins)
  const reminders = await readMetaFile(
    storage,
    REMINDERS_PATH,
    previous,
    snapshot,
    remindersOf,
    [],
    parseReminders,
  )
  return { graph: fold(pages, files), snapshot, pins, reminders }
}

/** One page's scan step: its mtime, then its resident record, carried over
 *  from `previous` when the mtime is unchanged. A page whose file vanished or
 *  cannot be read between the listing and this step is skipped (null) rather
 *  than failing the whole scan: the rest of the vault still opens, and the
 *  path has no snapshot entry, so the next build tries it again. */
async function scanPage(
  storage: VaultStorage,
  path: string,
  previous?: VaultIndex,
): Promise<{ path: string; lastModified: number; page: IndexPage } | null> {
  let lastModified: number
  try {
    lastModified = await storage.stat(path)
  } catch {
    return null
  }
  if (previous) {
    const carried = carryOver(path, lastModified, previous)
    if (carried) return { path, lastModified, page: carried }
  }
  let content: string
  try {
    content = await storage.read(path)
  } catch {
    return null
  }
  return {
    path,
    lastModified,
    page: {
      path,
      title: stem(path),
      kind: kindOf(path),
      content,
      links: parseLinks(content),
      assets: parseAssetPaths(content),
      boards: parseBoardRefs(content),
      lastModified,
    },
  }
}

/** Bounded-concurrency map that returns results in `items` order, so a
 *  parallel scan folds back into a deterministic, path-ordered map. */
async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await fn(items[index])
    }
  })
  await Promise.all(workers)
  return results
}

/** Read one of the app's hidden meta files into the index (ADR-0015): pins
 *  (design D1/D3) and reminder rules (add-reminders, ADR-0031) are the same
 *  read. The file's mtime joins the snapshot, so refresh re-reads it only when
 *  the file changed. A missing file is `fallback` — `VaultStorage.read`/`stat`
 *  reject on a missing path (ADR-0013), so absence is caught, not propagated —
 *  and a file that exists but cannot be read — removed between the two calls,
 *  a permission blip — keeps the previous value and loses its snapshot entry,
 *  so the next scan tries again instead of the whole scan failing.
 */
async function readMetaFile<T>(
  storage: VaultStorage,
  path: string,
  previous: VaultIndex | undefined,
  snapshot: Map<string, number>,
  current: (index: VaultIndex) => T,
  fallback: T,
  parse: (content: string) => T,
): Promise<T> {
  let mtime: number
  try {
    mtime = await storage.stat(path)
  } catch {
    return fallback // no meta file
  }
  snapshot.set(path, mtime)
  if (previous && previous.snapshot.get(path) === mtime) return current(previous)
  try {
    return parse(await storage.read(path))
  } catch {
    snapshot.delete(path)
    return previous === undefined ? fallback : current(previous)
  }
}

/** Write-through path for the app's own saves (ADR-0004, design B1): persist
 *  the page, re-parse it in memory, and heal the mtime snapshot so the next
 *  diff-rescan skips the file. Non-optimistic by construction — the page
 *  object changes only after the write resolves, so a failed write leaves
 *  the index consistent with disk. */
export async function upsertPage(
  storage: VaultStorage,
  current: VaultIndex,
  path: string,
  content: string,
): Promise<VaultIndex> {
  // A page always ends with one empty line (add-trailing-empty-line): normalize
  // before the write and before the parse, so the file and the index agree.
  const normalized = withTrailingBlankLine(content)
  await storage.write(path, normalized)
  const lastModified = await storage.stat(path)
  return {
    graph: patchPage(current.graph, path, pageRecord(path, normalized, lastModified)),
    snapshot: withSnapshot(current.snapshot, path, lastModified),
    pins: current.pins,
    reminders: current.reminders,
  }
}

/** A page's resident record at an mtime. Shared by a save and an on-demand
 *  reload, so the two can never parse the same text differently. */
function pageRecord(path: string, content: string, lastModified: number): IndexPage {
  return {
    path,
    title: stem(path),
    kind: kindOf(path),
    content,
    links: parseLinks(content),
    assets: parseAssetPaths(content),
    boards: parseBoardRefs(content),
    lastModified,
  }
}

/** One path's mtime in a copy of the snapshot, so the next diff-scan skips the
 *  file this pass already saw. */
function withSnapshot(
  snapshot: Map<string, number>,
  path: string,
  lastModified: number,
): Map<string, number> {
  const next = new Map(snapshot)
  next.set(path, lastModified)
  return next
}

/** The read side of a save: fold a page's text, already read from the folder by
 *  the caller, into the index without writing anything (the open page's reload
 *  from disk). The mtime is re-read so the snapshot heals and the next
 *  diff-scan skips the file; the folder is neither listed nor otherwise read,
 *  so the only pages that change are the one reloaded and the reverse indexes
 *  its references move. */
export async function applyPageText(
  storage: VaultStorage,
  current: VaultIndex,
  path: string,
  content: string,
): Promise<VaultIndex> {
  // Same normalization as a save (add-trailing-empty-line), so a reloaded file
  // and a written one agree.
  const normalized = withTrailingBlankLine(content)
  const lastModified = await storage.stat(path)
  return {
    graph: patchPage(current.graph, path, pageRecord(path, normalized, lastModified)),
    snapshot: withSnapshot(current.snapshot, path, lastModified),
    pins: current.pins,
    reminders: current.reminders,
  }
}

/** One saved record folded into the graph (ADR-0004's write-through, which
 *  "updates one object"): a save must not rebuild the vault's reverse indexes,
 *  which is vault-sized work on a page-sized change. Only what the record can
 *  change is touched: a name a new page introduces, the edges the old record
 *  carried and the new one carries, and — only when the file set itself grew —
 *  the lists derived from it. Everything else keeps its identity, so the
 *  graph's consumers memoize as if nothing else had moved. */
function patchPage(graph: Graph, path: string, page: IndexPage): Graph {
  const before = graph.pages.get(path)
  const pages = new Map(graph.pages)
  pages.set(path, page)
  // The file set is the same object when the save overwrote a file the vault
  // already listed, which is every save of a page that has a file.
  const files = graph.files.has(path) ? graph.files : new Set(graph.files).add(path)
  // A name belongs to the first page that has it, so an existing name keeps its
  // owner and a new page only claims a free one.
  const name = page.title.toLowerCase()
  const byName = graph.byName.has(name) ? graph.byName : new Map(graph.byName).set(name, path)
  // The file set grew (a new page), so the listings derived from it are rebuilt
  // once: `listBoards` sorts the vault's files, and both the list and the name
  // map come from it.
  const gathered = files !== graph.files
  const boards = gathered ? listBoards(files) : graph.boards
  return {
    pages,
    byName,
    backlinks: rewire(
      graph.backlinks,
      path,
      pageLinkKeys(before, byName),
      pageLinkKeys(page, byName),
    ),
    files,
    assets: gathered ? listAssets(files) : graph.assets,
    boards,
    boardsByName: gathered ? boardNameMap(boards) : graph.boardsByName,
    boardReferrers: rewire(
      graph.boardReferrers,
      path,
      pageBoardKeys(before, graph.boardsByName),
      pageBoardKeys(page, graph.boardsByName),
    ),
  }
}

/** The reverse-map keys one record contributes: its reference targets,
 *  lowercased, with a self-reference dropped exactly as `fold` drops it. */
function pageLinkKeys(page: IndexPage | undefined, byName: Map<string, string>): string[] {
  if (page === undefined) return []
  return page.links
    .map((link) => link.target.toLowerCase())
    .filter((target) => byName.get(target) !== page.path)
}

/** The board paths one record refers to (add-whiteboards, design D9): a name
 *  resolves through the board namespace, and an unknown name refers to nothing. */
function pageBoardKeys(page: IndexPage | undefined, boardsByName: Map<string, string>): string[] {
  if (page === undefined) return []
  const paths: string[] = []
  for (const ref of page.boards) {
    const path = boardsByName.get(ref.target.toLowerCase())
    if (path !== undefined) paths.push(path)
  }
  return paths
}

/** One reverse map with `path`'s edges moved from `before` to `after`: the
 *  referrers of a key the page stopped naming lose it, and a key it started
 *  naming gains it. A referrer list that becomes empty drops its key, so the
 *  map cannot fill with dead names. An added referrer appends: the arrays are
 *  read through `rows.ts`, which orders the rows by last-modified before they
 *  are shown, so their order is not a display order and a fold's scan-order
 *  insertion is not a property anything reads. */
function rewire(
  map: Map<string, string[]>,
  path: string,
  before: readonly string[],
  after: readonly string[],
): Map<string, string[]> {
  const dropped = before.filter((key) => !after.includes(key))
  const added = after.filter((key) => !before.includes(key))
  if (dropped.length === 0 && added.length === 0) return map
  const next = new Map(map)
  for (const key of dropped) {
    const list = next.get(key)
    if (list === undefined) continue
    const kept = list.filter((referrer) => referrer !== path)
    if (kept.length === 0) next.delete(key)
    else next.set(key, kept)
  }
  for (const key of added) {
    const list = next.get(key)
    if (list === undefined) next.set(key, [path])
    else if (!list.includes(path)) next.set(key, [...list, path])
  }
  return next
}

/** Write-through for pin edits (design D1/D3), mirroring upsertPage: write
 *  the meta file, re-read its mtime, and heal the snapshot so the next
 *  diff-rescan skips it. Non-optimistic by construction — the pins change in
 *  memory only after the write resolves, so a failed write leaves the index
 *  consistent with disk. */
export async function upsertPins(
  storage: VaultStorage,
  current: VaultIndex,
  pins: string[],
): Promise<VaultIndex> {
  const snapshot = await writeMetaFile(storage, current, PINS_PATH, pins, renderPins)
  return { graph: current.graph, snapshot, pins, reminders: current.reminders }
}

/** Write-through for reminder-rule edits (add-reminders), the same write as
 *  pins: the meta file, its re-read mtime, and the healed snapshot. */
export async function upsertReminders(
  storage: VaultStorage,
  current: VaultIndex,
  reminders: ReminderRule[],
): Promise<VaultIndex> {
  const snapshot = await writeMetaFile(storage, current, REMINDERS_PATH, reminders, renderReminders)
  return { graph: current.graph, snapshot, pins: current.pins, reminders }
}

/** Write one meta file and heal its snapshot entry, so the next diff-rescan
 *  skips it. Returns the snapshot the caller folds into its index; the write
 *  resolves first, so a failed write changes nothing in memory. */
async function writeMetaFile<T>(
  storage: VaultStorage,
  current: VaultIndex,
  path: string,
  value: T,
  render: (value: T) => string,
): Promise<Map<string, number>> {
  await storage.write(path, render(value))
  const snapshot = new Map(current.snapshot)
  snapshot.set(path, await storage.stat(path))
  return snapshot
}

const PINS_HEADER = '# Pinned pages - order is pin order, most recent first'

/** The on-disk form of the pins list (design D1): a markdown header, then
 *  one `- <path>` line per pin. An empty list still writes the header so the
 *  file is a stable, parseable artifact (parsePins ignores it). */
function renderPins(pins: string[]): string {
  const body = pins.map((pin) => `- ${pin}`).join('\n')
  return body === '' ? `${PINS_HEADER}\n` : `${PINS_HEADER}\n\n${body}\n`
}

function carryOver(
  path: string,
  lastModified: number,
  previous: VaultIndex,
): IndexPage | undefined {
  if (previous.snapshot.get(path) !== lastModified) return undefined
  return previous.graph.pages.get(path)
}

/** Scan scope (pages-folder-layout, design D2): `.md` file under `pages/` or
 *  `journals/`, no hidden path segment. Root-level and other-directory
 *  Markdown files are not pages, so `assets/` is unreachable by construction.
 *  A date-shaped name belongs to the journal, so a date-named file under
 *  `pages/` is excluded too, at any depth (design D3): `byName` must never
 *  hand a date name to a `pages/` path. */
export function isPagePath(path: string): boolean {
  const lower = path.toLowerCase()
  if (!lower.startsWith('pages/') && !lower.startsWith('journals/')) return false
  if (!lower.endsWith('.md')) return false
  if (hasHiddenSegment(path)) return false
  if (lower.startsWith('pages/') && journalDayName(stem(path)) !== null) return false
  return true
}

/** Board scan scope (add-whiteboards, design D1): a `.excalidraw` file under
 *  `boards/`, no hidden path segment. A `.excalidraw` elsewhere is an ordinary
 *  vault file: it opens (the extension decides the view), but it is not listed
 *  as a board. */
export function isBoardPath(path: string): boolean {
  const lower = path.toLowerCase()
  if (!lower.startsWith(BOARDS_DIR)) return false
  if (!lower.endsWith('.excalidraw')) return false
  return !hasHiddenSegment(path)
}

/** The vault's boards, path-ordered: `Graph.boards`, and the Boards listing
 *  (add-whiteboards, design D1/D9) — a filter over the files the scan already
 *  fetched, exactly like `listAssets`. */
export function listBoards(files: Iterable<string>): string[] {
  return [...files].filter(isBoardPath).sort()
}

/** A listed board's row label: its path inside `boards/`, so two boards with
 *  the same name in different folders read differently. */
export function boardName(path: string): string {
  return path.startsWith(BOARDS_DIR) ? path.slice(BOARDS_DIR.length) : path
}

/** A board's name — the token text, its filename without `.excalidraw`. */
export function boardStem(path: string): string {
  return baseName(path).slice(0, -BOARD_EXT.length)
}

/** Where a board named `name` lives (add-whiteboards, design D2/D3). */
export function boardPathForName(name: string): string {
  return `${BOARDS_DIR}${name}${BOARD_EXT}`
}

/** Whether any path segment begins with `.`: the one rule that keeps hidden
 *  files — and `.folio/`, the app's own meta directory — out of both the page
 *  set and the asset listing (design D2). */
export function hasHiddenSegment(path: string): boolean {
  for (const segment of path.split('/')) {
    if (segment.startsWith('.')) return true
  }
  return false
}

/** The vault's assets, path-ordered (ADR-0022): every non-hidden file under
 *  `assets/`, whatever its extension. `Graph.assets` is this, and the Assets
 *  section renders it — the rule lives here so the sidebar stays a renderer. */
export function listAssets(files: Iterable<string>): string[] {
  return [...files].filter((path) => path.startsWith(ASSETS_DIR)).sort()
}

/** Where the app writes dropped and pasted files (asset-drag-drop). */
const ASSETS_DIR = 'assets/'

/** Where boards live (add-whiteboards); the board token's name resolves here. */
const BOARDS_DIR = 'boards/'

/** The extension that makes a file under `boards/` a board. */
const BOARD_EXT = '.excalidraw'

/** A listed asset's row label: its path inside `assets/`, so two files with the
 *  same name in different folders read differently (vault-assets spec). A file
 *  referenced from outside `assets/` has no such form and keeps its path. */
export function assetName(path: string): string {
  return path.startsWith(ASSETS_DIR) ? path.slice(ASSETS_DIR.length) : path
}

/** The asset rows an open page shows (add-asset-navigation, design D1): the
 *  destinations its Markdown names, kept when the vault holds the file and it
 *  is not a page. Existence is read from `Graph.files` — the current listing —
 *  rather than from the page's own record, so a file deleted outside the app
 *  drops out on the next scan even though the page itself is carried over. */
export function pageAssets(page: IndexPage, graph: Graph): string[] {
  return page.assets.filter((path) => graph.files.has(path) && !isPagePath(path))
}

/** Resolve a board token's name to the board it names (add-whiteboards, design
 *  D2/D3): the existing board, else the path a board of that name would take,
 *  so a reference to a board that does not exist can still open and create it. */
export function resolveBoardPath(name: string, boardsByName: Map<string, string>): string {
  return boardsByName.get(name.toLowerCase()) ?? boardPathForName(name)
}

/** The pages whose Markdown writes a board reference to `path`
 *  (add-whiteboards: Referenced by), in scan order. */
export function boardReferrers(graph: Graph, path: string): string[] {
  return graph.boardReferrers.get(path) ?? []
}

/** Write-through for a board save (add-whiteboards, design D7/D9), mirroring
 *  `upsertPage`: persist the scene, make the file part of the listing the
 *  Boards section and the referrer map read, and leave the page scan untouched.
 *  Non-optimistic: the graph changes only after the write resolves, so a
 *  failed save leaves the index consistent with disk. */
export async function upsertBoard(
  storage: VaultStorage,
  current: VaultIndex,
  path: string,
  scene: string,
): Promise<VaultIndex> {
  await storage.write(path, scene)
  const files = new Set(current.graph.files)
  files.add(path)
  return {
    graph: fold(current.graph.pages, files),
    snapshot: current.snapshot,
    pins: current.pins,
    reminders: current.reminders,
  }
}

/** Parse the pins meta file: an ordered list of page paths (design D1).
 *  Header comments (`# ...`), blank lines, and lines that are not valid page
 *  paths are ignored; a leading `- ` list marker is stripped. Order is
 *  preserved — the file's line order IS the pin order (most recent first). */
export function parsePins(content: string): string[] {
  const pins: string[] = []
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim()
    if (line === '' || line.startsWith('#')) continue
    const candidate = line.startsWith('-') ? line.slice(1).trim() : line
    if (isPagePath(candidate)) pins.push(candidate)
  }
  return pins
}

/** Order the sidebar Pages list (design D5, static-navigation delta): pinned
 *  pages first in pin order (most recently pinned first), then the remaining
 *  pages by last-modified descending — path-ascending tiebreak for a stable
 *  listing. Pins naming no page in the set are skipped (self-healing: a
 *  deleted page's pin stays in the file but renders nowhere). */
export function orderPages(pages: Iterable<IndexPage>, pins: string[]): IndexPage[] {
  const byPath = new Map<string, IndexPage>()
  for (const page of pages) byPath.set(page.path, page)
  const pinnedRows: IndexPage[] = []
  const shown = new Set<string>()
  for (const path of pins) {
    const page = byPath.get(path)
    if (page && !shown.has(page.path)) {
      pinnedRows.push(page)
      shown.add(page.path)
    }
  }
  const rest = [...byPath.values()].filter((page) => !shown.has(page.path))
  rest.sort((a, b) => b.lastModified - a.lastModified || a.path.localeCompare(b.path))
  return [...pinnedRows, ...rest]
}

/** Title = filename with the final `.md` removed (design D1). */
export function stem(path: string): string {
  return baseName(path).slice(0, -3) // removes '.md'/' .MD' regardless of extension case
}

/** Kind: journal iff the path starts with the journals directory (F1). */
export function kindOf(path: string): 'journal' | 'page' {
  return path.startsWith('journals/') ? 'journal' : 'page'
}

/** The path a reference navigates to (design D2): a date name is the journal
 *  day, every other name is the page it matches, else a page under `pages/`
 *  that materializes on first save. No normalization — an unpadded date stays
 *  a page name, so it still matches its own reference text and backlinks. */
export function resolveReferencePath(name: string, byName: Map<string, string>): string {
  return journalDayName(name) !== null
    ? journalDayPath(name)
    : (byName.get(name.toLowerCase()) ?? `pages/${name}.md`)
}

/** Lowercased board name -> path over an already path-ordered board list. */
function boardNameMap(boards: string[]): Map<string, string> {
  const boardsByName = new Map<string, string>()
  for (const path of boards) {
    const name = boardStem(path).toLowerCase()
    if (!boardsByName.has(name)) boardsByName.set(name, path)
  }
  return boardsByName
}

/** Fold scanned pages into the graph: name resolution + backlinks (D5). */
function fold(pages: Map<string, IndexPage>, files: Set<string>): Graph {
  const byName = new Map<string, string>()
  const backlinks = new Map<string, string[]>()
  for (const [path, page] of pages) {
    const name = page.title.toLowerCase()
    if (!byName.has(name)) byName.set(name, path)
    for (const link of page.links) {
      const target = link.target.toLowerCase()
      // A page does not backlink itself; self-references stay outgoing only.
      if (byName.get(target) === path) continue
      const list = backlinks.get(target)
      if (list) list.push(path)
      else backlinks.set(target, [path])
    }
  }
  // Boards resolve in their own namespace (add-whiteboards, design D1/D9): a
  // board name never collides with a page name, and only a `#!` token feeds
  // the reverse set.
  const boards = listBoards(files)
  const boardsByName = boardNameMap(boards)
  const boardReferrers = new Map<string, string[]>()
  for (const [path, page] of pages) {
    for (const ref of page.boards) {
      const boardPath = boardsByName.get(ref.target.toLowerCase())
      if (boardPath === undefined) continue
      const list = boardReferrers.get(boardPath)
      if (list) list.push(path)
      else boardReferrers.set(boardPath, [path])
    }
  }
  return {
    pages,
    byName,
    backlinks,
    files,
    assets: listAssets(files),
    boards,
    boardsByName,
    boardReferrers,
  }
}
