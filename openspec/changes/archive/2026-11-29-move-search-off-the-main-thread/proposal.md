# Proposal

## Why

Typing in the search field violates the app's own budget at vault scale. The
spotlight runs the full uncapped search on every debounced keystroke, and the
fuzzy pass over page bodies costs 40ms at 500 pages, 143ms at 2000, and 374ms
at 5000, rising to 827ms for a two-term query - 98% of it Fuse's Bitap scan
over body text. Those are main-thread stalls in an input the constitution says
must stay imperceptible "however big the vault".

The query is already asynchronous in every way that matters to the user: the
spotlight debounces 120ms, keeps results null until a run lands, and the
results view receives the full list through a callback. Moving the work off
the main thread changes no observable outcome except the stall: measured in a
worker, the same 5000-page query takes 365ms while the main thread's worst
frame stays at its own 4ms budget, and the corpus hand-over (a structured
clone of the whole corpus, once per corpus identity) costs 19ms at that
scale, paid on the save path.

## What Changes

- **The search query runs off the main thread.** A `SearchRunner` seam owns
  the corpus and answers queries; where the platform provides workers the
  runner is a module Worker holding both case-mode Fuse indexes, and where it
  does not (jsdom, a browser without workers, a blocked construction) the
  runner computes in-process through the same pure functions. Ranking,
  tiers, grouping, and the short-term pass are untouched.
- **The corpus is handed over on identity change.** App posts the whole
  corpus to the runner when the graph changes (a save or a scan), never per
  keystroke; the runner rebuilds its indexes lazily per case mode, exactly
  when the spotlight's own code did.
- **Races resolve to the newest facts.** The spotlight drops a run superseded
  by a later keystroke; the runner re-answers a query whose reply was raced
  by a corpus change, against the new corpus.
- **The agent's search stays in-process.** It runs once per agent call, never
  on a keystroke, and its surface is gated off in the shipped build.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `search`: a new requirement states that the query is answered off the main
  thread, with results identical to the in-process ranking and the field
  accepting input while a query runs. The existing requirements are
  unchanged: matching, tiers, operators, grouping, the results view, and the
  keyboard flow already describe the shipped behaviour.

## Non-goals

- No change to what matches or how it ranks: the Fuse config, the tiers, the
  short-term whole-word pass, and the operators stay as they are.
- No corpus diffing: the whole corpus is handed over on identity change,
  19ms at 5000 pages, once per save.
- No worker for the agent's search, the reference completions, or anything
  else that never runs on a keystroke.
- No loading states beyond what exists: results stay null until a run lands,
  which the spotlight already renders as a hidden dropdown.
- No new storage, no new dependency: the worker imports the modules the app
  already ships.

## Impact

- `src/search/runner.ts` (new): the seam, the in-process runner, the worker
  client, and the lifecycle hook.
- `src/search/search.worker.ts` (new): the worker entry, holding both
  case-mode Fuse indexes over the posted corpus.
- `src/components/SearchSpotlight.tsx`: the Fuse and `searchDocs` imports go;
  the spotlight calls the runner and guards superseded runs.
- `src/App.tsx`: creates the runner from the corpus, passes it down.
- `src/components/SearchSpotlight.test.tsx`: the test harness injects the
  in-process runner (mechanical swap); one new case covers the superseded
  run.
- `src/search/runner.test.ts` (new): the client protocol against a scripted
  fake Worker - ordering, stale replies, dispose.
- Version bump: a patch for the feature commit (a fix to the typing budget),
  a patch for the archive commit.
