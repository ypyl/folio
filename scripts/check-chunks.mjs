// Fail the build when the app's lazy chunks form a static-import cycle.
//
// Why this exists: the board editor and the diagram engine are two lazy chunks
// that share libraries. Vite's manual chunk groups decide which chunk a shared
// module lands in, and a group's recursive dependency capture can put a module
// both engines need into one of them. The result is a static cycle
// (`board -> mermaid -> board`), and at runtime whichever chunk evaluates first
// reads `undefined` from the other: the board pane reports "The board editor
// could not be loaded" and a diagram fails to draw, in the shipped build only,
// while the dev server (no chunking) is fine.
//
// A cycle is invisible to the type checker, the unit tests, and the dev-server
// e2e suite, so it is checked here instead, from the build's own output.
//
// Usage: node scripts/check-chunks.mjs   (run by `npm run build`)

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const DIR = join(process.cwd(), 'dist', 'assets')
const STATIC_IMPORT = /from\s*"\.\/([^"]+\.js)"/g

/** Every chunk's static imports, as `chunk -> [chunk]`. */
function imports() {
  const graph = new Map()
  for (const file of readdirSync(DIR).filter((f) => f.endsWith('.js'))) {
    const source = readFileSync(join(DIR, file), 'utf8')
    const targets = new Set()
    for (const [, target] of source.matchAll(STATIC_IMPORT)) targets.add(target)
    graph.set(file, [...targets])
  }
  return graph
}

/** Cycles in the static graph, each reported as the path that closes it. */
function cycles(graph) {
  const found = []
  const state = new Map()
  const walk = (node, path) => {
    if (state.get(node) === 'done') return
    if (state.get(node) === 'open') {
      found.push([...path.slice(path.indexOf(node)), node])
      return
    }
    state.set(node, 'open')
    path.push(node)
    for (const next of graph.get(node) ?? []) {
      if (graph.has(next)) walk(next, path)
    }
    path.pop()
    state.set(node, 'done')
  }
  for (const node of graph.keys()) walk(node, [])
  return found
}

const graph = imports()
const found = cycles(graph)
if (found.length > 0) {
  console.error('chunk check — the build has a static import cycle:')
  for (const path of found) console.error(`  ${path.join(' -> ')}`)
  console.error(
    'A cycle means one chunk reads undefined bindings from the other at runtime, so the\n' +
      'feature it draws fails in the shipped build only. Check the codeSplitting groups in\n' +
      'vite.config.ts: a module both engines use must live in a chunk both import.',
  )
  process.exit(1)
}
console.log(`chunk check — ${graph.size} chunks, no static cycle`)
