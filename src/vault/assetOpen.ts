// Opening a vault file (open-vault-assets, ADR-0021, ADR-0022): a page's
// markdown can link to a file in the vault by path — `[Q3 report](assets/q3-report.pdf)`
// — and the browser has nothing served at that path, so the link is dead. This
// module turns such a target into an openable one: the file's bytes, read
// through the storage seam, handed to the browser as a `blob:` URL, either in a
// new tab or as a download.
//
// It lives in the vault layer because it has two callers with two different
// questions: the editor hands in an href from the document, where a destination
// is a URL and may be percent-encoded, and the app hands in a path from the
// folder listing, which is already the file's literal name and must not be
// decoded. `openVaultTarget` answers the first, `openVaultPath` the second;
// neither the classification nor the IO is editor-specific (ADR-0010).
//
// The decision half — which targets qualify, what type they are, which of the
// two branches they take — is pure and tested directly; the DOM calls sit
// behind `Openers`, so the decisions are exercised without a browser. What
// opens is a copy: the browser cannot hand a file on disk to the operating
// system in place, so the vault file is never written and never watched for a
// change made outside. Markdown stays canonical (ADR-0001).

import { baseName, splitExtension } from './link'

/** Control characters are never part of a vault name (`names.ts` refuses
 *  them), and a browser strips leading C0 controls from a URL before reading
 *  its scheme: a destination carrying one is refused rather than trimmed, so
 *  `\x01javascript:` cannot turn into a script link. */
export function hasControlCharacter(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (code <= 0x1f || code === 0x7f) return true
  }
  return false
}

/** Vault-relative only: a path carrying a scheme (`http:`, `https:`, `data:`,
 *  `blob:`), a control character, or starting at `/` is not a vault path.
 *  Shared with the image resolver (`fit-vault-images-to-pane`) and with the
 *  index's asset-reference extraction, so "what counts as a vault path" has
 *  exactly one definition. */
export function isVaultRelative(src: string): boolean {
  return (
    src !== '' &&
    !hasControlCharacter(src) &&
    !src.startsWith('/') &&
    !/^[a-z][a-z0-9+.-]*:/i.test(src)
  )
}

/** Whether a Markdown image's destination may load as an image: only a vault
 *  path, with no surrounding space and no scheme or control character. A
 *  browser trims space around an attribute URL, so a destination that does not
 *  equal its trimmed form is refused too; a remote URL is never fetched. */
export function isVaultImageDestination(src: string): boolean {
  return src === src.trim() && isVaultRelative(src)
}

/** Extensions the browser displays when a window is pointed at their bytes,
 *  and the type to point it with. Everything else takes the download branch,
 *  where the application the operating system registered for that type opens
 *  it (design D3).
 *
 *  Deliberately its own list rather than `dropAssets`'s image set: that one
 *  decides which markdown form a drop writes, this one which files preview.
 *  SVG is absent on purpose: a `blob:` document inherits the app's origin, so a
 *  top-level SVG would run its own script with the app's storage access. An SVG
 *  still renders inline as an image, which cannot script. */
const DISPLAYABLE: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  avif: 'image/avif',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  mp4: 'video/mp4',
  webm: 'video/webm',
  ogv: 'video/ogg',
  txt: 'text/plain',
  text: 'text/plain',
  log: 'text/plain',
  json: 'application/json',
}

/** What a path the browser has no preview for is served as. */
const UNKNOWN_TYPE = 'application/octet-stream'

/** How long an opened file's URL stays alive. A window takes the bytes when it
 *  loads them, so revoking after that is harmless; revoking before it would
 *  kill a slow load. */
const REVOKE_AFTER_MS = 60_000

/** Percent-decoding, with the literal path as the fallback for a destination
 *  that carries a `%` the browser cannot decode. The one rule for reading a
 *  destination back as a vault path: the index (`assetPath`), the open gesture
 *  (`vaultTarget`), and the image pass all use it, so a path any one of them
 *  resolves is a path they all resolve. A markdown destination carries `%20`
 *  where the file's name has a space, so a path used as written would name no
 *  file. */
export function decodeVaultPath(path: string): string {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}

/** Schemes the browser can open; anything else (a vault path, a fragment) is
 *  not a target this app can open. */
const EXTERNAL_SCHEMES = new Set(['http:', 'https:', 'mailto:'])

/**
 * Open `href` in the browser: a new tab, or the system browser when the app runs
 * installed. `noopener` keeps the opened page out of this window. Only a URL
 * that already carries a scheme the browser can open is ever opened — a vault
 * path or a fragment would otherwise resolve against the app's own origin and
 * open a tab showing a 404. The `www.` form a writer types counts as https.
 *
 * It lives here, with the rest of "what counts as a target", because both
 * editors ask the same question (ADR-0010).
 */
export function openExternal(href: string | null | undefined): boolean {
  if (!href) return false
  const candidate = /^www\./i.test(href) ? `https://${href}` : href
  let url: URL
  try {
    // No base: a relative href throws here rather than resolving to the app's
    // own origin, which is what makes it recognisable as not-external.
    url = new URL(candidate)
  } catch {
    return false
  }
  if (!EXTERNAL_SCHEMES.has(url.protocol)) return false
  window.open(url.href, '_blank', 'noopener,noreferrer')
  return true
}

/** A bare URL in the `www.` form a writer types. It is a link target, never a
 *  vault path: without this it would be claimed as a relative path and never
 *  reach `openExternal`, which is the rule that opens it as https. */
const BARE_WWW = /^www\./i

/** The vault path a link targets, or null when the target is not one: an
 *  external URL, a fragment, an absolute path, an empty href, a path that
 *  steps outside the vault with a `.` or `..` segment, or an escape the browser
 *  cannot decode. The path is decoded, so the `%20` a Markdown destination
 *  carries for a space reaches the storage seam as the space the file has
 *  (design D7); whether the decoded path is otherwise valid is the storage's
 *  call (ADR-0013). */
export function vaultTarget(href: string | null | undefined): string | null {
  // A fragment is not a path — `#section` names a place in this document, and
  // nothing is served at it (spec: non-external targets do not open).
  if (!href || href.startsWith('#') || BARE_WWW.test(href) || !isVaultRelative(href)) return null
  let decoded: string
  try {
    // Strict, unlike `decodeVaultPath`: a destination the browser cannot
    // decode names no file this vault holds, so the open gesture refuses it.
    // The index and the image pass keep the literal instead, so a file whose
    // name really does carry a `%` still lists and still renders.
    decoded = decodeURIComponent(href)
  } catch {
    return null
  }
  // Refuse traversal here rather than trusting every storage to repeat the
  // path contract: `%2e%2e` decodes into a parent segment too.
  if (!isVaultRelative(decoded)) return null
  if (decoded.split('/').some((segment) => segment === '.' || segment === '..')) return null
  return decoded
}

/** A path's extension, lowercased and without the dot; '' when it has none. The
 *  one splitting rule is `link`'s, so a name the asset flow reads and a name
 *  this module types agree. */
function extensionOf(path: string): string {
  return splitExtension(baseName(path)).ext.slice(1).toLowerCase()
}

/** The type to serve a vault path as. */
export function mimeFor(path: string): string {
  const ext = extensionOf(path)
  return Object.hasOwn(DISPLAYABLE, ext) ? DISPLAYABLE[ext] : UNKNOWN_TYPE
}

/** Whether a vault path names a board file (add-whiteboards: the extension
 *  decides the view). Any `.excalidraw` file opens in the board editor, whether
 *  or not it sits under `boards/`. */
export function isBoardTarget(path: string): boolean {
  return path.toLowerCase().endsWith('.excalidraw')
}

/** Workbook extensions the sheet view opens (open-spreadsheets-in-app): the
 *  extension decides the view, like a board's. Legacy `.xls` and current
 *  `.xlsx` only; whether the bytes are a readable workbook is the viewer's
 *  call, not this module's. */
const SHEET_EXTENSIONS = new Set(['xlsx', 'xls'])

/** Whether a vault path names an Excel workbook the sheet view opens. Any
 *  `.xlsx` or `.xls` file, wherever it lives and in either case. */
export function isSheetTarget(path: string): boolean {
  return SHEET_EXTENSIONS.has(extensionOf(path))
}

/** HTML extensions the HTML view opens (open-html-files-in-app): the
 *  extension decides the view, like a workbook's. `.html` and legacy `.htm`
 *  only; whether the bytes render is the browser's call, not this module's. */
const HTML_EXTENSIONS = new Set(['html', 'htm'])

/** Whether a vault path names an HTML file the HTML view opens. Any `.html`
 *  or `.htm` file, wherever it lives and in either case. */
export function isHtmlTarget(path: string): boolean {
  return HTML_EXTENSIONS.has(extensionOf(path))
}

/** Whether the browser shows these bytes in a window rather than downloading
 *  them: the branch the open gesture takes (spec: what opens follows the type). */
export function isDisplayable(path: string): boolean {
  return Object.hasOwn(DISPLAYABLE, extensionOf(path))
}

/** How to read a vault file's bytes: the shape the storage seam's binary read
 *  already has, so a vault hands its own reader straight through. */
type AssetReader = (path: string) => Promise<Blob>

/** The reader for a page with no vault behind it: it cannot answer, so a vault
 *  link opens nothing. The adapter's reader before one is attached, and the
 *  fallback for a pane that has none. */
export const noVaultReader: AssetReader = () => Promise.reject(new Error('no vault open'))

/** The DOM side of opening, injected so the decisions above can be exercised
 *  without a browser (design D8). */
type Openers = {
  /** Open a blank window *now*, before the read, and return a handle to it;
   *  null when no window could be opened. The read fills it later, or discards
   *  it by closing it. */
  openTab: () => { setUrl: (url: string) => void; close: () => void } | null
  /** Hand the bytes to the browser as a download, for a type it cannot show. */
  download: (url: string, name: string) => void
}

/** The real openers. The blank window is opened before the read because a user
 *  gesture is what allows a window at all (design D4), and its `opener` is
 *  cleared so a file that carries script of its own cannot reach the app. */
const domOpeners: Openers = {
  openTab: () => {
    const opened = window.open('', '_blank')
    if (!opened) return null
    opened.opener = null
    return {
      setUrl: (url) => {
        opened.location.href = url
      },
      close: () => opened.close(),
    }
  },
  download: (url, name) => {
    const link = document.createElement('a')
    link.href = url
    link.download = name
    link.click()
  },
}

/** Open a path the vault already holds: a listing row, or a reference that was
 *  matched against the listing. The path is used as the file's literal name —
 *  no percent-decoding, because it did not come from a URL — which is what lets
 *  a name carrying a `%` open the file it actually names (ADR-0021). What opens
 *  is a copy (ADR-0021): the vault file is never written, and nothing in the app
 *  changes state. Reporting is the same as `openVaultTarget`'s. */
export async function openVaultPath(
  path: string,
  read: AssetReader,
  openers: Openers = domOpeners,
): Promise<boolean> {
  const tab = isDisplayable(path) ? openers.openTab() : null
  let bytes: Blob
  try {
    bytes = await read(path)
  } catch {
    tab?.close()
    return false
  }
  // `slice` retypes the bytes without copying them: the type travels with the
  // URL, and it is what makes the browser display rather than download.
  const url = URL.createObjectURL(bytes.slice(0, bytes.size, mimeFor(path)))
  if (tab) tab.setUrl(url)
  else openers.download(url, baseName(path))
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS)
  return true
}

/** Read `href`'s vault file and open it, reporting whether anything opened. A
 *  target that is not a vault path, or a file the vault cannot resolve, opens
 *  nothing and leaves the app as it is (spec: an unresolvable vault target
 *  opens nothing). A window that could not be opened falls back to the download
 *  branch, so the file still reaches the user. */
export async function openVaultTarget(
  href: string,
  read: AssetReader,
  openers: Openers = domOpeners,
): Promise<boolean> {
  const path = vaultTarget(href)
  if (path === null) return false
  return openVaultPath(path, read, openers)
}
