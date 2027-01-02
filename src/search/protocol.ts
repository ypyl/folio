// The message contract between the search runner's client and its worker
// (move-search-off-the-main-thread). Pure types, no imports, so the worker
// bundle and the app bundle can both hold it without either dragging in the
// other's world: the client also runs where no worker exists, and the worker
// never imports the app.

import type { SearchDoc, SearchResult } from './core'

/** Worker to main thread, sent as soon as the worker's script has evaluated.
 *  A client that must not wait for a worker it is discarding still does: a
 *  terminate aimed at a worker whose script is still loading cancels a script
 *  fetch the browser deduplicates for the next worker at the same URL, and
 *  that worker then stays silent forever (verified in Chromium). The ready
 *  message is the safe moment to terminate. */
export type SearchReady = { kind: 'ready' }

/** A reply to a query. The revision is the one the query was answered
 *  against, so a corpus posted while the query ran is recognizable and the
 *  query can be answered again against the newer corpus. */
export type SearchResults = {
  kind: 'results'
  id: number
  revision: number
  results: SearchResult[]
}

export type SearchResponse = SearchReady | SearchResults

/** Main thread to worker. A corpus post replaces the whole corpus; a query is
 *  answered against whatever corpus the worker holds by the time it runs
 *  (message order is the synchronization). */
export type SearchRequest =
  | { kind: 'corpus'; revision: number; docs: SearchDoc[] }
  | {
      kind: 'query'
      id: number
      revision: number
      query: string
      caseSensitive: boolean
    }
