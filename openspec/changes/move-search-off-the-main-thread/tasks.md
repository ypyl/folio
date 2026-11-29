# Tasks

## 1. The runner seam

- [x] 1.1 Create `src/search/runner.ts`: the `SearchRunner` seam
  (`setDocs`, `run`, `dispose`), the in-process runner (lazy Fuse per case
  mode, `searchDocs`), the worker client (FIFO posts, revision echo,
  stale-reply re-send, dispose resolves pending empty, construction refused
  falls back), and the lifecycle hook keyed on corpus identity. Verify by
  running the new `src/search/runner.test.ts` (below) green.
- [x] 1.2 Create `src/search/search.worker.ts`: the module worker holding
  both case-mode Fuse indexes over the posted corpus, answering queries with
  the shared `searchDocs`. Verify by reading that it imports only `fuse.js`
  and `./core` and duplicates no ranking logic.
- [x] 1.3 Write `src/search/runner.test.ts` against a scripted fake Worker:
  the in-process runner matches `searchDocs` exactly; a query is answered
  after a corpus posted before it; a stale-revision reply is re-sent against
  the new corpus; dispose resolves pending runs empty; a refused Worker
  construction falls back to in-process. Verify by running it.

## 2. The spotlight calls the runner

- [x] 2.1 In `src/components/SearchSpotlight.tsx`, replace the `docs` prop
  with a `runner` prop, drop the Fuse/`searchDocs` imports and the
  `fuseFor` cache, and make `run` await the runner guarded by a run id, so
  a superseded run's reply changes nothing. Verify by reading the render:
  per keystroke the component does one state set, one timer arm, and one
  postMessage.
- [x] 2.2 In `src/components/SearchSpotlight.test.tsx`, swap the harness to
  inject the in-process runner and add a case where a slow first run is
  superseded by a second (the dropdown shows the second run's results).
  Verify by running the file green.
- [x] 2.3 In `src/App.tsx`, create the runner from the corpus with the new
  hook and pass it to the spotlight; the agent's search stays in-process.
  Verify by running the App integration suite green, including every
  `searchInput()` case.

## 3. The build and the run

- [x] 3.1 Verify `npm run build` emits the worker chunk and the app bundle
  references it, and the PWA precache includes it (search stays offline).
- [x] 3.2 Run the unit and integration suites, `npx tsc -b`, `npx oxlint
  --deny-warnings`, and the whole e2e suite - Chromium runs the real worker,
  so every existing search e2e exercises the off-thread path; sweep dev
  servers with `npm run kill:dev`.

## 4. Version

- [x] 4.1 Bump `version` in `package.json` (patch: a fix to the typing
  budget) and regenerate `CHANGELOG.md` with `npm run changelog`.

## Workflow follow-up

- Archive the change, syncing the main `search` spec (the added requirement)
  and moving the change directory.
- Push `master` to every remote and publish the patch release at the feature
  commit, with notes drawn from `CHANGELOG.md`.
