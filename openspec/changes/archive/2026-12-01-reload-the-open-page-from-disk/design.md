# Design

## Context

See `proposal.md` for why. The pieces this builds on:

- `VaultStorage` is the only filesystem door (ADR-0003), so the read goes through
  `storage.read(path)` and `storage.stat(path)`.
- The index is a disposable in-memory picture of the folder (ADR-0004). Its
  write-through actions (`useIndex`) already read from, patch, and publish it
  with guards for a folder switch and a concurrent refresh.
- The open page's editor is seeded once per pane identity and remounted when
  `seedVersion` moves; the existing re-seed path (`drafts.reseed` plus the
  version bumps) is what already handles an external edit that the focus-driven
  refresh noticed.
- The elsewhere-edit signal and its "take the version on disk" control stay as
  they are; this adds an explicit request, not a replacement.

## Goals / Non-Goals

**Goals:**

- One file read per activation, no folder listing, nothing written.
- The reloaded page's references, backlinks, and Contents follow at once.
- Cost sits off the keystroke path: the typing budget is unchanged.

**Non-Goals:**

- A reload of a board, a whole folder, or a page other than the open one.
- Any watcher, timer, or automatic reload.
- A keyboard chord: every plausible one (`Mod-R`, `Shift-Mod-R`) is the
  browser's own reload, and claiming it would be hostile. The control is the
  command, so the shortcuts sheet (which lists chords) gains no row.
- Caret, scroll, and undo continuity across a reload: the pane remounts, exactly
  as it does when a clean page takes the folder's newer text today.

## Decisions

### D1: Read the open file through `VaultStorage`, not a scan

A scan reads every note and lists the folder, which is vault-sized work for a
one-file question. `storage.read(path)` on the open path answers it, and the
folder is never listed. Alternative considered and rejected: forcing
`buildIndex` on activation. It also reintroduces a stale picture of every other
page and the scan's cost for no benefit.

### D2: Patch the index with the read text; do not write it back

`upsertPage` writes and re-parses; this needs only the second half. A new
`applyPageText(storage, current, path, content)` builds the page record from the
text the app already read, stats the file for the snapshot's mtime, and folds it
in with the existing `patchPage`. Wired as a `useWriteThrough` action over
`'graph'`, so a folder switch or a refresh that lands mid-read behaves exactly
as a save does: the result is dropped instead of publishing over a newer index.

Choices worth naming:

- The stat is kept because the snapshot is what the next diff-scan compares. A
  reload that healed nothing would re-read the file on the next refresh, which
  is harmless but pointless.
- The read happens in `App` (which already holds `rawStorage`), so exactly one
  read reaches the file; the index action parses and publishes.
- `patchPage` copies the pages map, so an activation is O(notes) plus O(this
  file's size). That is vault-sized work on an explicit click, off the typing
  path; nothing here runs per keystroke.

### D3: Replace the page through the existing re-seed path

After a successful read and publish: `drafts.reseed(path, text)`,
`setDraftVersion`, `setSeedVersion`. The pane remounts on the new seed because
its key carries `seedVersion`, which is the same route an external edit already
takes when the draft is clean. No second "set the editor's text" mechanism.

### D4: A dirty draft is confirmed before its text is replaced

The confirmation uses the app's existing modal pattern (a native `<dialog>` with
Cancel focused, Escape acting as Cancel, as `ConfirmReminderReplace` does). The
guard is on the draft's status, not on whether the file changed: a reload is a
request to take the file's text, so unsaved edits are the only thing at risk.

The discarded text must not be written afterwards. Two guards:

- `drafts.reseed` makes the draft clean with the file's text, so the debounced
  writer's compare-skip drops a write that was still pending (`draft.content ===
  draft.saved`).
- A new `cancelPage(path)` on the writers deletes that path's pending entry, so
  a flush that fires between the read starting and the reseed cannot carry the
  discarded text.

An in-flight write started before the click can still land after the read; that
race predates this change (a dirty page's save overwrites an external edit
whenever it wins) and heals on the next refresh, which is why the
elsewhere-edit signal exists.

### D5: Availability is App's decision, the bar renders what it is given

`onReload` is passed only while the open thing is a page or journal day the
index lists with a file: not for a board, an asset, search results, the
no-folder state, or a page that has no file yet. That mirrors how `onRevealPage`
and `onLocateDay` already work, and keeps the rule in one place instead of
spreading `mode` checks through the bar.

### D6: The failure is a derived fact, not a timer

`App` keeps `reloadFailure: { path, version } | null` and derives the flag from
`draftVersion`, which already moves when a page opens, a draft is edited, or a
save lands. So the report clears on the next page, edit, or save without an
effect, a timeout, or a store. `saveStateLabel` gains `reloadFailed`, ordered
after the folder phases and before the save states: the page is not unsaved, it
is the reload that did not happen.

## Risks / Trade-offs

- **A wide-bar control for a rare action** → it is small, sits in the path group
  where the file it reads is named, and carries an accessible name that says
  what it reads; no chord, no menu, no palette.
- **A reload can look like a no-op** when the file did not change → that is the
  honest answer; the page remounts and reads clean.
- **Remount loses the caret** → accepted; a reload is the user asking for the
  file's text, and the same remount already happens when a clean page takes an
  external edit.
- **The index patch is O(notes)** → only on activation, never on a keystroke;
  the alternative (a per-page derived index) is a larger design than this
  change needs.
- **A pending or in-flight save can race the read** → see D4; pending writes are
  cancelled and dropped, and the in-flight window matches today's behavior.
