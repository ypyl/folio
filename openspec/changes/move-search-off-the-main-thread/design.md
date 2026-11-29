# Design

## Context

See proposal.md - Why. The measured facts this design stands on (500-page
steps, ~2KB pages, the production `searchDocs` over synthetic vaults):

| Cost | 500 pages | 2000 | 5000 |
|---|---|---|---|
| Fuzzy query, main thread (per debounced keystroke) | 40ms | 143ms | 374ms |
| Two-term query | - | ~330ms | 827ms |
| Title-only fuzzy query (5000) | - | - | 7.7ms |
| Corpus structured clone (once per corpus identity) | - | - | 19ms |
| Worker spawn + clone + Fuse build (once) | - | - | 233ms |
| Same query in a worker, worst main-thread frame | - | - | 4.1ms |

98% of the query cost is Fuse's Bitap scan over body text; the short-term
whole-word pass peaks at 79ms. The spotlight debounces 120ms, keeps results
null until a run lands, and reports the uncapped list to App, so the answer
being asynchronous is already the shipped shape.

## Goals / Non-Goals

**Goals:**

- Typing in the search field stays at frame budget at any vault size.
- Byte-identical results: the same pure functions run, only elsewhere.
- One code path for the answer: the ranking lives where it lives today, and
  both engines call it.

**Non-Goals:**

- No ranking change, no corpus diffing, no worker for non-keystroke search.
- No new UI: a run in flight renders exactly as today's debounce window
  does - nothing, until it lands.

## Decisions

**A `SearchRunner` seam, created once, fed corpora.** `setDocs(docs)` on
identity change, `run(query, caseSensitive) => Promise<SearchResult[]>`,
`dispose()`. The runner is created once for the app's life (a worker spawn is
233ms at scale; a per-corpus spawn would pay it per save) and lives in a ref,
updated by an effect keyed on the corpus identity - the same ref-and-effect
shape the agent's search index uses. Creating it tries a module Worker and
falls back to the in-process runner when there is none or construction is
refused, the `modelContext`/`handleStore` house pattern: jsdom runs the
in-process engine, Chromium runs the worker, and neither branch knows about
the other.

**The worker owns both case-mode Fuse indexes, built lazily.** The spotlight
today builds each mode's index on its first use and keeps both until the
corpus changes; the worker does exactly that (`fuseOptions` is pure and
shared), so the Fuse memory moves off the main thread with the work.

**Message ordering does the synchronization, and `ready` guards the worker's
own birth.** `postMessage` is FIFO, so a corpus posted before a query is
applied before that query runs; no ack, no ready-gating of queries. The
`ready` announcement the worker posts at script evaluation exists for exactly
one lifecycle fact, measured while wiring the engine: Chromium deduplicates
the script fetch of module workers at the same URL, and a `terminate` aimed
at a worker whose script is still loading cancels that shared fetch - a
second worker constructed at the same URL then stays silent forever.
StrictMode's throwaway first mount constructs and disposes a worker inside
exactly that window, so a dispose never terminates an unready worker: the
zombie's `ready` message is the terminate. A reply is stale only when a newer
corpus was posted while the query ran; the client recognizes it by the
revision the reply echoes and re-sends the same query against the new
revision. The re-send cannot loop: each one needs another corpus change to go
stale again, and a corpus change is a save.

**The spotlight guards superseded runs by id.** Runs overlap only when typing
outruns the worker (a 374ms query against a 120ms debounce); the newest run
id wins and the older reply is dropped, so the dropdown never shows a result
list the query has moved past. `run` keeps its contract otherwise: the
results land, `onQueryResult` reports them, the case toggle re-runs
immediately.

**App hands over the corpus, not the graph.** The `searchCorpus` memo already
keys on graph identity; the runner effect keys on the corpus array, so a save
costs one 19ms clone at 5000 pages and a keystroke costs nothing. The save
path is not the typing path (AGENTS.md), and 19ms once per save is inside
its budget.

**The agent's search stays in-process.** It runs at most once per agent
call, never on a keystroke, and its surface is gated off in the shipped
build; wiring it to the worker would buy nothing and couple the gate to the
protocol.

## Risks / Trade-offs

- [A folder switch while a query is in flight] → The corpus post is FIFO, so
  the worker answers against the new folder or the reply is stale and
  re-sent; the spotlight's `disabled` and close-on-switch behavior already
  keep the dropdown out of sight until a fresh run lands.
- [A browser refuses worker construction (policy, memory)] → The runner
  falls back to in-process and the app behaves exactly as it does today.
- [The worker chunk in the PWA precache] → It is small (Fuse plus the ranking
  module) and precaching it is correct: search works offline, as it does
  today.
- [Two corpora in memory during a clone] → The clone is one array handed to
  `postMessage`; the old corpus is dropped with the graph that produced it.
