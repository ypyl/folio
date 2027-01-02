// The search runner (move-search-off-the-main-thread): the seam between the
// app's surfaces and wherever the query is computed. Where the platform
// provides workers the runner is a module worker holding the corpus and both
// case-mode Fuse indexes, so the query never touches the main thread; where it
// does not - jsdom, a browser without workers, a refused construction - the
// same ranking runs in-process. Both engines call the same pure functions, so
// the answer is identical either way.

import { useEffect, useRef } from 'react'
import Fuse from 'fuse.js'
import { fuseOptions, searchDocs, type SearchDoc, type SearchResult } from './core'
import type { SearchRequest, SearchResponse } from './protocol'

export interface SearchRunner {
  /** The corpus to answer from. A call replaces the whole corpus; the runner
   *  rebuilds what it holds lazily, on the next query. */
  setDocs(docs: SearchDoc[]): void
  /** Answer a query against the corpus the runner holds. Never rejects: a
   *  disposed or superseded run resolves empty. */
  run(query: string, caseSensitive: boolean): Promise<SearchResult[]>
  /** Release what the runner holds. Pending runs resolve empty. */
  dispose(): void
}

/** The in-process engine: the spotlight's own former rule, unchanged - each
 *  case mode's Fuse is built on its first use and kept until the corpus
 *  changes. */
export function createInlineRunner(): SearchRunner {
  let docs: SearchDoc[] = []
  const byMode = new Map<boolean, Fuse<SearchDoc>>()
  return {
    setDocs(next) {
      docs = next
      byMode.clear()
    },
    run(query, caseSensitive) {
      let fuse = byMode.get(caseSensitive)
      if (!fuse) {
        fuse = new Fuse(docs, fuseOptions(caseSensitive))
        byMode.set(caseSensitive, fuse)
      }
      return Promise.resolve(searchDocs(fuse, query, caseSensitive))
    },
    dispose() {
      byMode.clear()
    },
  }
}

/** The worker engine. Message order is the whole protocol: a corpus posted
 *  before a query is applied before that query runs, so there is no ready
 *  state and no ack. A reply carries the revision it was answered against; a
 *  revision the client no longer holds means a save landed while the query
 *  ran, and the query is sent again against the newer corpus. The re-send
 *  cannot loop: each round needs another corpus change to go stale again, and
 *  a corpus change is a save.
 *
 *  Three facts shape the lifecycle. Dispose releases the worker and the next
 *  corpus post takes a new one: React StrictMode mounts, cleans up, and mounts
 *  again in development, so a permanent dispose would kill the engine after
 *  the throwaway first mount and every later query would answer empty. A run
 *  issued while disposed answers empty instead of reviving, so a floating
 *  timer after a real unmount cannot strand a worker nobody will dispose. And
 *  a refused construction - a policy, a memory ceiling - falls back to the
 *  in-process engine over the corpus already handed over: the refusal costs
 *  where the query runs, not whether it answers.
 */
function createWorkerRunner(): SearchRunner {
  let worker: Worker | null = null
  let fallback: SearchRunner | null = null
  let docs: SearchDoc[] = []
  let revision = 0
  let nextId = 1
  let disposed = false
  /** Whether the live worker's script has evaluated (its `ready` message). */
  let ready = false
  const pending = new Map<
    number,
    { resolve: (results: SearchResult[]) => void; query: string; caseSensitive: boolean }
  >()
  const onmessage = (event: MessageEvent<SearchResponse>): void => {
    const message = event.data
    // The worker's script has evaluated (see protocol.ts, SearchReady): from
    // here a terminate cannot cancel a script fetch another engine shares.
    if (message.kind === 'ready') {
      ready = true
      return
    }
    const run = pending.get(message.id)
    if (!run) return
    if (message.revision !== revision) {
      worker?.postMessage({
        kind: 'query',
        id: message.id,
        revision,
        query: run.query,
        caseSensitive: run.caseSensitive,
      } satisfies SearchRequest)
      return
    }
    pending.delete(message.id)
    run.resolve(message.results)
  }
  const post = (message: SearchRequest): boolean => {
    if (worker === null) {
      try {
        worker = new Worker(new URL('./search.worker.ts', import.meta.url), {
          type: 'module',
        })
        worker.onmessage = onmessage
      } catch {
        fallback = createInlineRunner()
        fallback.setDocs(docs)
        return false
      }
    }
    worker.postMessage(message)
    return true
  }
  return {
    setDocs(next) {
      docs = next
      disposed = false
      revision++
      if (post({ kind: 'corpus', revision, docs: next } satisfies SearchRequest)) return
      fallback?.setDocs(next)
    },
    run(query, caseSensitive) {
      if (disposed) return Promise.resolve([])
      if (fallback !== null) return fallback.run(query, caseSensitive)
      return new Promise<SearchResult[]>((resolve) => {
        const id = nextId++
        pending.set(id, { resolve, query, caseSensitive })
        post({ kind: 'query', id, revision, query, caseSensitive } satisfies SearchRequest)
      })
    },
    dispose() {
      disposed = true
      for (const run of pending.values()) run.resolve([])
      pending.clear()
      const zombie = worker
      worker = null
      ready = false
      if (zombie === null) {
        fallback?.dispose()
        return
      }
      if (ready) {
        zombie.terminate()
        return
      }
      // The zombie's script is still loading. Terminating it now would cancel
      // a script fetch the browser deduplicates for the next engine at the same
      // URL, and that engine would stay silent forever (verified in Chromium,
      // the StrictMode throwaway mount's shape). The zombie announces itself
      // when its script has evaluated; the announcement is the terminate.
      zombie.onmessage = () => zombie.terminate()
    },
  }
}

/** The runner this app runs on: the worker where the platform provides one,
 *  the in-process engine otherwise. A platform without workers (jsdom, an
 *  older browser) answers in-process; a refused construction falls back inside
 *  the worker engine itself, at the moment it happens. */
export function createSearchRunner(): SearchRunner {
  if (typeof Worker === 'undefined') return createInlineRunner()
  return createWorkerRunner()
}

/** The runner as App holds it: created once for the app's life (a worker spawn
 *  is a real cost at vault scale, and the corpus is posted, not rebuilt), fed
 *  the corpus whenever its identity changes - a save or a scan, never a
 *  keystroke - and disposed on unmount. */
export function useSearchRunner(docs: SearchDoc[]): SearchRunner {
  /* oxlint-disable react/refs */
  const ref = useRef<SearchRunner | null>(null)
  if (ref.current === null) ref.current = createSearchRunner()
  useEffect(() => {
    ref.current?.setDocs(docs)
  }, [docs])
  useEffect(() => () => ref.current?.dispose(), [])
  return ref.current
  /* oxlint-enable react/refs */
}
