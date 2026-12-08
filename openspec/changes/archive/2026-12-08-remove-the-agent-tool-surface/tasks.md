# Tasks

## 1. Remove the surface and its wiring

- [x] 1.1 Delete `src/agent/` (registration, tools, actions, the record, the
      fake, and every test beside them) and verify `npx tsc -b` reports only the
      references left in `App` and the bar.
- [x] 1.2 Remove App's agent wiring: the deps ref and its effect, the agent
      search memo, the `registerAgentTools` effect, `useActivity`, and the bar's
      activity prop. Verify the app mounts and a page opens with the folder
      fixture still passing in `src/App.integration.test.tsx`.
- [x] 1.3 Remove the status bar's `agent: n` disclosure, its panel, and its
      stylesheet rules, leaving the version badge as the bar's only disclosure.
      Verify `src/components/StatusBar.test.tsx` (agent describe deleted) and the
      bar's remaining tests pass.
- [x] 1.4 Delete the `replaceMarkdown` seam through `src/editor/editor.ts`,
      `src/editor/codemirror.ts`, `src/editor/fakeEditor.ts`, and
      `src/components/EditorPane.tsx`, keeping `appendMarkdown` and
      `staticBlocks`. Verify reminders and presentations tests still pass.

## 2. Delete the harnesses and the agent e2e suites

- [x] 2.1 Delete `devtools/webmcp-agent/` and `examples/folio-agent/`, and check
      nothing in the repo still references either path (`rg` over the tree).
- [x] 2.2 Delete `tests/e2e/agent.spec.ts`, `agent-consumer.spec.ts`, and
      `agent-browser.spec.ts`, then run `npx playwright test` and confirm the
      remaining suites pass.

## 3. Guard the absence

- [x] 3.1 Add an integration test that stubs `document.modelContext` with a
      recorder, mounts the app, opens the folder fixture, and asserts no tool was
      registered and no `retire` path was taken. Verify it passes and that it
      fails if a registration is re-added (flip it once by hand).
- [x] 3.2 Add a status bar test asserting the trailing edge holds the version
      badge and no `agent:` control with a page open. Verify it fails against the
      pre-removal bar.

## 4. Docs and records

- [x] 4.1 Write `adr/0038-agents-work-the-markdown-through-a-skill.md` (Status:
      Accepted) recording the decision and superseding 0036, mark
      `adr/0036-*.md` as "Superseded by ADR-0038", and update its row in
      `adr/README.md`. Verify the table's status column matches the records.
- [x] 4.2 Remove README's `## Agents` section and any remaining mention of the
      tool surface, keeping the `skills/folio-vault` link where it teaches the
      vault. Verify no README sentence names a control or tool that no longer
      exists.
- [x] 4.3 Remove DESIGN.md's two agent passages: the bar's agent activity
      sentence and the agent activity panel paragraph. Verify no DESIGN.md
      passage describes a control the app no longer draws.

## 5. Integration and gate

- [x] 5.1 Run the full unit and integration suite, `npx tsc -b`,
      `npx oxlint --deny-warnings --format=agent`, and `npm run build`.
- [x] 5.2 Run the full e2e suite against a real browser, and sweep leftover dev
      servers with `npm run kill:dev` afterwards.
- [x] 5.3 Bump `version` in `package.json` by a minor (a user-visible removal)
      and run `npm run changelog` so the badge's panel names the change.

## Workflow follow-up

- Archive the change: retire the `agent-tools` and `agent-activity` capabilities
  (delete their main specs), apply the `diagnostics` delta, and bump the version
  in the archive commit.
- Push `master` to `origin` and `nas`, and publish the GitHub Release at the
  feature commit tagged `v<version>` with notes drawn from `CHANGELOG.md`.
