#!/usr/bin/env node
// Read-only check of a Folio vault folder against the rules the app's index
// applies. The app's own sources are canonical (src/vault/*.ts); this script
// mirrors them so an agent working with file tools can self-check.
//
//   node check-vault.mjs <vault-dir> [--all]
//
// Exit 1 when an error would make Folio ignore or misread a file. Warnings and
// notes never change the exit code. `--all` also prints notes (dangling
// references, ignored Markdown), which are normal in a healthy vault.

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

// --- the app's rules, copied ------------------------------------------------

/** src/vault/parse.ts — one regex for all four reference forms. */
const REF =
  /(?<![\w])#!\\?\[\\?\[([^\]]+)\]\]|(?<![\w])#!([\w-]+)(?![\w/-])|(?<![\w])#\\?\[\\?\[([^\]]+)\]\]|(?<![\w])#([\w-]+)(?![\w/-])/g

/** src/vault/names.ts */
const UNSAFE_CHARACTER = /[<>:"/\\|?*]|\p{Cc}/u
const DEVICE_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i

function isWritableFileName(name) {
  return name !== '' && !UNSAFE_CHARACTER.test(name) && !DEVICE_NAME.test(name)
}

/** src/vault/dates.ts */
const DATE_NAME = /^(\d{4})-(\d{2})-(\d{2})$/
const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

function journalDayName(name) {
  const match = DATE_NAME.exec(name)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1) return null
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
  const length = month === 2 && leap ? 29 : MONTH_LENGTHS[month - 1]
  return day <= length ? name : null
}

/** src/vault/trailing.ts */
function withTrailingBlankLine(text) {
  const body = text.replace(/(?:\n[ \t]*)+$/, '')
  return body === '' ? '\n' : `${body}\n\n`
}

/** src/vault/index.ts */
function hasHiddenSegment(path) {
  return path.split('/').some((segment) => segment.startsWith('.'))
}

function isPagePath(path) {
  const lower = path.toLowerCase()
  if (!lower.startsWith('pages/') && !lower.startsWith('journals/')) return false
  if (!lower.endsWith('.md')) return false
  if (hasHiddenSegment(path)) return false
  if (lower.startsWith('pages/') && journalDayName(stem(path)) !== null) return false
  return true
}

function isBoardPath(path) {
  const lower = path.toLowerCase()
  return lower.startsWith('boards/') && lower.endsWith('.excalidraw') && !hasHiddenSegment(path)
}

function stem(path) {
  return path.split('/').pop().slice(0, -3)
}

/** src/vault/index.ts `boardStem`, which drops the whole `.excalidraw`. */
function boardStem(path) {
  return path.split('/').pop().slice(0, -'.excalidraw'.length)
}

/** src/vault/reminders.ts */
const RULE_LINE = /^[-*+]?\s*(once|daily|weekly|monthly|yearly)\s+(\d{4}-\d{2}-\d{2})\s+(.+)$/

/** src/vault/parse.ts, for a single line of a meta file. */
function firstPageReference(text) {
  for (const match of text.matchAll(REF)) {
    const bracketed = match[1] ?? match[3]
    const target = (bracketed ?? match[2] ?? match[4]).trim()
    const board = match[1] !== undefined || match[2] !== undefined
    if (board || target === '' || !isWritableFileName(target)) continue
    return target
  }
  return null
}

/** src/vault/assetOpen.ts */
function decodeVaultPath(path) {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}

function isVaultRelative(src) {
  return src !== '' && !src.startsWith('/') && !/^[a-z][a-z0-9+.-]*:/i.test(src)
}

/** src/vault/parse.ts `assetPath`, for one destination body. */
function assetPath(body) {
  let path = body.trim()
  if (path.startsWith('#')) return null
  if (path.startsWith('<') && path.endsWith('>')) path = path.slice(1, -1)
  const titled = /^(.*?)\s+("[^"]*"|'[^']*')$/.exec(path)
  if (titled) path = titled[1]
  const decoded = decodeVaultPath(path)
  return isVaultRelative(decoded) ? decoded : null
}

// --- the walk --------------------------------------------------------------

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'coverage', 'test-results'])

function walk(root, rel = '') {
  const out = []
  let entries
  try {
    entries = readdirSync(join(root, rel), { withFileTypes: true })
  } catch {
    return out
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    const child = rel === '' ? entry.name : `${rel}/${entry.name}`
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) out.push(...walk(root, child))
    } else if (entry.isFile()) {
      out.push(child)
    }
  }
  return out
}

// --- checks ----------------------------------------------------------------

const findings = []
const report = (level, path, message) => findings.push({ level, path, message })

function check(root) {
  const files = walk(root).sort()
  const fileSet = new Set(files)
  const pages = files.filter(isPagePath)
  const journals = new Set(pages.filter((path) => path.toLowerCase().startsWith('journals/')))
  const boards = files.filter(isBoardPath)
  const assets = files.filter((path) => path.toLowerCase().startsWith('assets/'))
  const byName = new Map()
  const boardsByName = new Map()

  // Names, page placement, and the shape of every page file.
  for (const path of pages) {
    const name = stem(path)
    const lower = name.toLowerCase()
    const underPages = path.toLowerCase().startsWith('pages/')

    if (underPages && DATE_NAME.test(name) && journalDayName(name) === null) {
      report('warn', path, 'date-shaped but not a real day: it is an ordinary page name')
    }
    if (name.trim() !== name) {
      report('error', path, 'the name has leading or trailing whitespace, which references trim')
    }
    if (name.includes(']')) {
      report('warn', path, 'the name contains "]", so no reference form can name it')
    }
    if (!isWritableFileName(name)) {
      report('error', path, 'the name is not a legal file name on Windows')
    }

    const owner = byName.get(lower)
    if (owner === undefined) byName.set(lower, path)
    else report('warn', path, `shadowed by ${owner}: both are the page "${name}"`)

    const text = readFileSync(join(root, path), 'utf8')
    if (text.charCodeAt(0) === 0xfeff) report('warn', path, 'starts with a BOM')
    // Line endings and the terminal empty line are healed by the app's next save
    // and change nothing a reader sees, so they are notes, not warnings.
    if (text.includes('\r')) report('note', path, 'has CRLF line endings; Folio writes LF')

    if (text !== '' && text !== withTrailingBlankLine(text)) {
      report('note', path, 'does not end with exactly one empty line (the app writes "body\\n\\n")')
    }
  }

  // Files the scan drops for a reason worth naming. A date-named Markdown file
  // under pages/ is not a page at all (ADR-0019), so it never reaches the loop
  // above.
  for (const path of files) {
    const lower = path.toLowerCase()
    if (!lower.startsWith('pages/') || !lower.endsWith('.md')) continue
    const name = stem(path)
    if (journalDayName(name) !== null) {
      report(
        'error',
        path,
        `a date-named file under pages/ is invisible to Folio; the day lives at journals/${name}.md`,
      )
    }
  }

  // Journal day names.
  for (const path of journals) {
    const name = stem(path)
    if (journalDayName(name) === null) {
      report('note', path, 'not a calendar day: a journal-kind page with no calendar cell')
    }
  }

  // Boards: listed name and a parseable scene.
  for (const path of boards) {
    const name = boardStem(path)
    const lower = name.toLowerCase()
    if (!boardsByName.has(lower)) boardsByName.set(lower, path)
    else report('warn', path, `shadowed by ${boardsByName.get(lower)}: both are the board "${name}"`)
    let scene
    try {
      scene = JSON.parse(readFileSync(join(root, path), 'utf8'))
    } catch (error) {
      report('error', path, `not valid JSON: ${error.message}`)
      continue
    }
    if (scene.type !== 'excalidraw') report('error', path, 'is not an Excalidraw scene (type)')
    if (!Array.isArray(scene.elements)) report('error', path, 'has no "elements" array')
  }

  // References and links inside every page.
  for (const path of pages) {
    const text = readFileSync(join(root, path), 'utf8')

    const reported = new Set()
    for (const match of text.matchAll(REF)) {
      const board = match[1] !== undefined || match[2] !== undefined
      const bracketed = match[1] ?? match[3]
      const target = (bracketed ?? match[2] ?? match[4]).trim()
      if (target === '' || !isWritableFileName(target)) continue
      if (board) {
        if (!boardsByName.has(target.toLowerCase()) && !reported.has(`!${target}`)) {
          reported.add(`!${target}`)
          report('note', path, `board reference #!${target} has no board (valid; opens empty)`)
        }
        continue
      }
      const day = journalDayName(target)
      const targetPath = day !== null ? `journals/${day}.md` : byName.get(target.toLowerCase())
      if (targetPath === undefined && !reported.has(target)) {
        reported.add(target)
        report('note', path, `#${target} has no page yet (valid; it materializes on save)`)
      }
    }

    for (const destination of assetDestinations(text)) {
      const target = assetPath(destination)
      if (target === null || fileSet.has(target) || isPagePath(target)) continue
      report('warn', path, `link destination "${target}" names no file in the vault`)
    }
  }

  // .folio meta files.
  checkPins(root, byName)
  checkReminders(root, byName)

  // Markdown the app does not read.
  for (const path of files) {
    if (!path.toLowerCase().endsWith('.md') || isPagePath(path) || path.startsWith('.folio/')) {
      continue
    }
    const lower = path.toLowerCase()
    if (lower.startsWith('pages/') && journalDayName(stem(path)) !== null) continue
    report('note', path, 'ignored: a page lives under pages/ or journals/')
  }

  return { pages: pages.length, journals: journals.size, boards: boards.length, assets: assets.length }
}

/** The body of every `](` … `)` on each line, the way the index reads a
 *  destination (src/vault/parse.ts). Percent-decoding happens later. */
function assetDestinations(text) {
  const found = []
  for (const line of text.split('\n')) {
    let opened = line.indexOf('](')
    while (opened !== -1) {
      const close = matchingParen(line, opened + 1)
      if (close === -1) break
      found.push(line.slice(opened + 2, close))
      opened = line.indexOf('](', close + 1)
    }
  }
  return found
}

function matchingParen(line, open) {
  let depth = 0
  for (let i = open; i < line.length; i++) {
    if (line[i] === '(') depth++
    else if (line[i] === ')' && --depth === 0) return i
  }
  return -1
}

function checkPins(root, byName) {
  const path = '.folio/pins.md'
  let text
  try {
    text = readFileSync(join(root, path), 'utf8')
  } catch {
    return
  }
  text.split('\n').forEach((raw, index) => {
    const line = raw.trim()
    if (line === '' || line.startsWith('#')) return
    const candidate = line.startsWith('-') ? line.slice(1).trim() : line
    if (!isPagePath(candidate)) {
      report('warn', `${path}:${index + 1}`, `ignored: "${candidate}" is not a page path`)
    } else if (!byName.has(stem(candidate).toLowerCase())) {
      report('note', `${path}:${index + 1}`, `pin names no page the folder holds: ${candidate}`)
    }
  })
}

function checkReminders(root, byName) {
  const path = '.folio/reminders.md'
  let text
  try {
    text = readFileSync(join(root, path), 'utf8')
  } catch {
    return
  }
  const seen = new Map()
  text.split('\n').forEach((raw, index) => {
    const line = raw.trim()
    if (line === '' || line.startsWith('#')) return
    const match = RULE_LINE.exec(line)
    if (!match) {
      report('warn', `${path}:${index + 1}`, `ignored: not a reminder rule: ${line}`)
      return
    }
    if (journalDayName(match[2]) === null) {
      report('warn', `${path}:${index + 1}`, `ignored: ${match[2]} is not a real calendar day`)
      return
    }
    const target = firstPageReference(match[3])
    if (target === null) {
      report('warn', `${path}:${index + 1}`, 'ignored: the rule names no page reference')
      return
    }
    const key = target.toLowerCase()
    if (seen.has(key)) {
      report(
        'warn',
        `${path}:${index + 1}`,
        `second rule for #[[${target}]] (first on line ${seen.get(key)}); a page has one`,
      )
    } else seen.set(key, index + 1)
    if (!byName.has(key) && journalDayName(target) === null) {
      report('note', `${path}:${index + 1}`, `rule names a page with no file yet: ${target}`)
    }
  })
}

// --- output ----------------------------------------------------------------

const args = process.argv.slice(2)
const showAll = args.includes('--all')
const target = args.find((arg) => !arg.startsWith('--'))
if (!target) {
  console.error('usage: node check-vault.mjs <vault-dir> [--all]')
  process.exit(2)
}

const root = resolve(target)
try {
  if (!statSync(root).isDirectory()) throw new Error('not a directory')
} catch {
  console.error(`check-vault: ${root} is not a directory`)
  process.exit(2)
}
if (!['pages', 'journals', 'assets', 'boards', '.folio'].some((dir) => {
  try {
    statSync(join(root, dir))
    return true
  } catch {
    return false
  }
})) {
  console.error(`check-vault: ${root} does not look like a Folio vault (no pages/, journals/, …)`)
  process.exit(2)
}

const counts = check(root)
const order = { error: 0, warn: 1, note: 2 }
findings.sort((a, b) => order[a.level] - order[b.level] || a.path.localeCompare(b.path))
const SHOWN_PER_LEVEL = 30
const shown = showAll ? findings : findings.filter((finding) => finding.level !== 'note')
const tally = { error: 0, warn: 0, note: 0 }
for (const finding of findings) tally[finding.level]++

console.log(`folio-vault: ${root}`)
console.log(
  `  ${counts.pages} pages, ${counts.journals} journal days, ${counts.boards} boards, ${counts.assets} assets`,
)
const label = { error: 'ERROR', warn: 'warn ', note: 'note ' }
for (const level of ['error', 'warn', 'note']) {
  const ofLevel = shown.filter((finding) => finding.level === level)
  for (const finding of ofLevel.slice(0, SHOWN_PER_LEVEL)) {
    console.log(`  ${label[level]} ${finding.path}  ${finding.message}`)
  }
  if (ofLevel.length > SHOWN_PER_LEVEL) {
    console.log(`  … ${ofLevel.length - SHOWN_PER_LEVEL} more ${level}s`)
  }
}
if (!showAll && tally.note > 0) console.log(`  (${tally.note} notes hidden; pass --all to see them)`)

const summary = `${tally.error} error${tally.error === 1 ? '' : 's'}, ${tally.warn} warning${
  tally.warn === 1 ? '' : 's'
}, ${tally.note} note${tally.note === 1 ? '' : 's'}`
console.log(summary)
process.exit(tally.error > 0 ? 1 : 0)
