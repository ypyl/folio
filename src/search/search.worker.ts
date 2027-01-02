// The worker side of the search runner (move-search-off-the-main-thread). It
// holds the corpus and both case-mode Fuse indexes, built lazily on first use
// (the spotlight's own rule), and answers every query with the app's shared
// ranking - the same `searchDocs` the in-process engine calls, so an answer is
// identical wherever it was computed. It imports nothing that touches the DOM
// or React, so the worker bundle stays small and the app's bundle never gains
// it.

import Fuse from 'fuse.js'
import { fuseOptions, searchDocs, type SearchDoc, type SearchResult } from './core'
import type { SearchRequest, SearchResponse } from './protocol'

let docs: SearchDoc[] = []
const byMode = new Map<boolean, Fuse<SearchDoc>>()

const fuseFor = (caseSensitive: boolean): Fuse<SearchDoc> => {
  let fuse = byMode.get(caseSensitive)
  if (!fuse) {
    fuse = new Fuse(docs, fuseOptions(caseSensitive))
    byMode.set(caseSensitive, fuse)
  }
  return fuse
}

// The DOM library types `self` as the window, whose postMessage wants a
// target origin; in a worker it takes only the message. Cast once, at the edge.
const port = self as unknown as {
  onmessage: ((event: MessageEvent<SearchRequest>) => void) | null
  postMessage(message: SearchResponse): void
}

port.onmessage = (event) => {
  const message = event.data
  if (message.kind === 'corpus') {
    docs = message.docs
    byMode.clear()
    return
  }
  const results: SearchResult[] = searchDocs(
    fuseFor(message.caseSensitive),
    message.query,
    message.caseSensitive,
  )
  port.postMessage({ kind: 'results', id: message.id, revision: message.revision, results })
}

// The script has evaluated: this is the safe moment for a client that is
// holding this worker only to retire it (see protocol.ts, SearchReady).
port.postMessage({ kind: 'ready' })
