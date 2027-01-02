import { afterEach, describe, expect, it, vi } from 'vitest'
import Fuse from 'fuse.js'
import { createInlineRunner, createSearchRunner } from './runner'
import { fuseOptions, searchDocs, type SearchDoc, type SearchResult } from './core'
import type { SearchRequest, SearchResponse } from './protocol'

// The runner seam (move-search-off-the-main-thread). Two engines answer with
// the same pure ranking, so the contract tests are the same for both; the
// worker client's own facts - message order, the revision echo, the re-send on
// a stale reply, the dispose - are driven through a scripted fake Worker,
// because jsdom has none and the real worker is the e2e's to exercise.

const DOCS: SearchDoc[] = [
  { path: 'pages/Ops.md', title: 'Ops', kind: 'page', text: 'we run docker in production' },
  { path: 'pages/Notes.md', title: 'Notes', kind: 'page', text: 'docker notes and more' },
]

/** The in-process answer, as a baseline both engines must match. */
function inProcess(docs: SearchDoc[], query: string): SearchResult[] {
  return searchDocs(new Fuse(docs, fuseOptions(false)), query, false)
}

/** A fake Worker the test scripts: it records posts and lets the test deliver
 *  replies, standing in for the real worker's message loop. */
class FakeWorker {
  onmessage: ((event: MessageEvent<SearchResponse>) => void) | null = null
  readonly posted: SearchRequest[] = []
  terminated = false

  constructor(_url: unknown, _options: unknown) {}

  postMessage(message: SearchRequest): void {
    this.posted.push(message)
  }

  terminate(): void {
    this.terminated = true
  }

  /** Deliver a reply as if the worker sent it. */
  reply(response: SearchResponse): void {
    this.onmessage?.({ data: response } as MessageEvent<SearchResponse>)
  }
}

function lastWorker(): FakeWorker {
  return (Worker as unknown as { constructed: FakeWorker[] }).constructed.at(-1)!
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('the in-process runner', () => {
  it('answers exactly what searchDocs answers', async () => {
    const runner = createInlineRunner()
    runner.setDocs(DOCS)
    expect(await runner.run('docker', false)).toEqual(inProcess(DOCS, 'docker'))
    expect(await runner.run('zzz', false)).toEqual([])
  })

  it('replaces the corpus when setDocs is called again', async () => {
    const runner = createInlineRunner()
    runner.setDocs(DOCS)
    const next: SearchDoc[] = [
      { path: 'pages/Only.md', title: 'Only', kind: 'page', text: 'docker here' },
    ]
    runner.setDocs(next)
    const found = await runner.run('docker', false)
    expect(found.map((r) => r.path)).toEqual(['pages/Only.md'])
  })
})

describe('the worker runner', () => {
  function install(): void {
    vi.stubGlobal(
      'Worker',
      class extends FakeWorker {
        static constructed: FakeWorker[] = []
        constructor(url: unknown, options: unknown) {
          super(url, options)
          // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
          ;(this.constructor as unknown as { constructed: FakeWorker[] }).constructed.push(this)
        }
      },
    )
  }

  it('posts the corpus and the query in order, and resolves the reply', async () => {
    install()
    const runner = createSearchRunner()

    runner.setDocs(DOCS)
    // The construction is lazy: the worker exists once a corpus needs posting.
    expect(lastWorker()).toBeInstanceOf(FakeWorker)
    const answer = runner.run('docker', false)
    const posted = lastWorker().posted
    expect(posted[0]?.kind).toBe('corpus')
    expect(posted[1]?.kind).toBe('query')

    lastWorker().reply({
      kind: 'results',
      id: 1,
      revision: 1,
      results: inProcess(DOCS, 'docker'),
    })
    expect(await answer).toEqual(inProcess(DOCS, 'docker'))
  })

  it('answers again against a newer corpus when a reply is raced by a save', async () => {
    install()
    const runner = createSearchRunner()
    runner.setDocs(DOCS)
    const answer = runner.run('docker', false)

    // A save lands while the query is away: the reply names the old revision.
    runner.setDocs([
      ...DOCS,
      { path: 'pages/New.md', title: 'New', kind: 'page' as const, text: '' },
    ])
    lastWorker().reply({
      kind: 'results',
      id: 1,
      revision: 1,
      results: inProcess(DOCS, 'docker'),
    })
    expect(lastWorker().posted.at(-1)?.kind).toBe('query')
    if (lastWorker().posted.at(-1)?.kind === 'query') {
      expect(lastWorker().posted.at(-1)?.revision).toBe(2)
    }

    // The re-sent query's reply resolves the same promise.
    lastWorker().reply({
      kind: 'results',
      id: 1,
      revision: 2,
      results: inProcess(DOCS, 'docker'),
    })
    expect(await answer).toEqual(inProcess(DOCS, 'docker'))
  })

  it('drops a reply for a run the client no longer holds', async () => {
    install()
    const runner = createSearchRunner()
    runner.setDocs(DOCS)
    const answer = runner.run('docker', false)
    runner.dispose()
    // The reply for a disposed run is not awaited by anyone who would show it.
    lastWorker().reply({ kind: 'results', id: 1, revision: 1, results: [] })
    expect(await answer).toEqual([])
    expect(lastWorker().terminated).toBe(true)
  })

  it('takes a fresh worker for the corpus posted after a dispose', async () => {
    install()
    const runner = createSearchRunner()
    runner.setDocs(DOCS)
    const first = lastWorker()
    runner.dispose()

    // StrictMode's throwaway first mount disposes; the real mount's corpus
    // post must get a working engine again. The disposed worker is retired only
    // once its script has evaluated - a terminate aimed mid-load cancels the
    // script fetch the browser deduplicates for the next engine at the same
    // URL, and that engine then stays silent forever.
    first.reply({ kind: 'ready' })
    expect(first.terminated).toBe(true)

    runner.setDocs(DOCS)
    const second = lastWorker()
    expect(second).not.toBe(first)
    const answer = runner.run('docker', false)
    const asked = second.posted.find((m) => m.kind === 'query')
    if (asked?.kind !== 'query') throw new Error('no query posted')
    second.reply({
      kind: 'results',
      id: asked.id,
      revision: asked.revision,
      results: inProcess(DOCS, 'docker'),
    })
    expect(await answer).toEqual(inProcess(DOCS, 'docker'))
  })

  it('answers a run issued while disposed as empty, without a worker', async () => {
    install()
    const runner = createSearchRunner()
    runner.setDocs(DOCS)
    const before = lastWorker()
    runner.dispose()
    expect(await runner.run('docker', false)).toEqual([])
    // No new worker was taken for the floating run.
    expect(lastWorker()).toBe(before)
  })
})

describe('the engine this platform gets', () => {
  it('falls back to the in-process engine where there is no Worker', async () => {
    vi.stubGlobal('Worker', undefined)
    const runner = createSearchRunner()
    runner.setDocs(DOCS)
    expect(await runner.run('docker', false)).toEqual(inProcess(DOCS, 'docker'))
  })

  it('falls back when the construction is refused', async () => {
    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          throw new Error('blocked by policy')
        }
      },
    )
    const runner = createSearchRunner()
    runner.setDocs(DOCS)
    expect(await runner.run('docker', false)).toEqual(inProcess(DOCS, 'docker'))
  })
})
