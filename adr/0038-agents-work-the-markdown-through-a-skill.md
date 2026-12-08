# ADR-0038: An agent works the Markdown through a skill, not a tool surface

- Status: Accepted
- Date: 2026-12-08
- Supersedes: [ADR-0036](0036-agent-actions-are-app-actions-with-an-actor.md)

## Context

ADR-0036 exposed a tool surface to browser agents through WebMCP so that an
installed assistant would act through the app's own actions instead of guessing
at its DOM. The reason was a real gap: the app owns conventions a caller cannot
infer. A date-shaped name is a journal day, a reference is `#word` or
`#[[Page]]`, a reminder is a rule line with a grammar, a task is a `- [ ]`
marker, and a write has to pass the drafts, the saver, and the index or the
sidebar and the backlinks start lying.

That gap has since been closed from the other side. `skills/folio-vault` teaches
a coding agent the folder's rules — the layout, the two reference forms, the file
shape, the reminder grammar, the journal naming — and ships a read-only checker
the agent runs before it reports back. An agent with file tools and that skill
writes text the app reads back correctly, which is what the surface existed to
guarantee.

What remains is the cost. The surface is a live write API inside the page for
anything that can reach `document.modelContext`, it has to be kept in step with
every app action, and its record, its status-bar disclosure, its probe extension,
its sample extension, and three end-to-end suites exist only to serve it. The
browsers that expose the interface are still origin-trial builds, so in practice
the path is exercised by the app's own tests and by nobody's work.

## Decision

**The app exposes no agent tool surface. An agent edits the Markdown files
directly, guided by `skills/folio-vault` and checked by its checker before it
reports back.**

- The model-context registration, the twelve tools, the actions behind them, the
  test fake, the probe extension, and the sample extension are deleted.
- The session record of what an agent did is deleted with them: nothing can
  produce an entry, and a control that always reads `agent: 0` claims work the
  app can no longer do. The app's own writes stay reviewable in the session trace.
- The editor seam `replaceMarkdown`, which existed for an exact-match
  `edit_note`, goes with the actions. `appendMarkdown` (reminders) and
  `staticBlocks` (presentations) stay, because the app itself calls them.
- The app still owns its conventions; it just does not export them as a schema.
  A caller that ignores them produces text the app reads as plain Markdown —
  visible and fixable — rather than an API call the app was supposed to make
  sense of.

## Consequences

- Agents and the user write the same kind of thing: files. Nothing in the running
  page is a write path any more, and no browser interface is a precondition for
  an agent to work a vault.
- The conventions live in one place that ships with the repo, and a change to
  them is a change to the skill and the parser together, not a schema and an
  action and a test.
- An agent's write is no longer attributed in the app. The trace records it as an
  ordinary write from outside the app, with its path and size, and the edit is
  visible where the text is; there is no per-action record of which tool did it.
  Anyone who needs that needs a different design (a watcher with an identity,
  which the app deliberately does not have).
- Reviving the surface is a new decision, not a flag: the deleted modules live in
  git and in the archive, and this record states what would have to change again
  (the skill stops covering the conventions, or the browsers ship the interface
  and users ask for it) before it comes back.
- Two ADRs no longer apply to the code: this one replaces ADR-0036, and the
  record's mirroring into the trace in ADR-0035 now covers the app's own writes
  alone.
