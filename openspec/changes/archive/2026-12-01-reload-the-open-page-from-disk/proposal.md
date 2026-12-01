# Proposal

## Why

The folder is the database, and the app already follows changes made outside it,
but only on a refresh: a window that regains focus or a tab that becomes visible
again. An edit made to the open file by another tool while the tab stays focused
is invisible, so the reader can only get it by reloading the whole tab (losing
their place in the app) or by giving the window focus away and back. The vault
requirement already covers folder-wide refreshes; what is missing is one
file, pulled on request, without a scan.

## What Changes

- The wide status bar's path group gains a reload control beside the open item's
  name. It is offered only while the open page or journal day has a file in the
  folder: not for a page with no file yet, not on search results, not on the
  no-folder state, and not on a board.
- Activating it reads that one file (a single read, never a folder scan),
  replaces the open page's text with what the file holds, and re-parses that one
  page into the index so its references, backlinks, and Contents follow. Nothing
  is written to the folder.
- A page with nothing unsaved is replaced on activation. A page with unsaved
  edits is asked first: a confirmation naming the page and warning that the
  unsaved edits are discarded, with Cancel as the focused answer, and the reload
  happens only on confirmation.
- A failed read is not silent: the page, its draft, and the index are left as
  they were and the bar reports "Reload failed" until the next reload succeeds,
  the page's save state changes, or another page opens.
- The reload never happens on its own: no watcher, no timer, no reload when a
  file changes underneath the open page.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `vault`: the requirement "The vault reflects changes made outside the app"
  gains an explicit on-demand read of the open page's file: one file read, no
  scan, nothing written, and a page with no file has nothing to reload.
- `editing`: the requirement "The status bar shows the open page's path, save
  state, and elsewhere-edit signal" gains the path group's reload control, the
  confirmation before discarding unsaved edits, and the failure report.
- `workspace`: the requirement "The status bar spans the wide workspace"
  enumerates the bar's controls, so it gains the reload control in that list
  (the bar's display-only segments still perform no action).

## Non-goals

- Reloading a board, an asset, or the whole folder. The folder-wide refresh
  stays what it is (opening, window focus, tab visibility), with no new scan.
- Watching the folder. No file watcher, no poll, no automatic reload of the open
  page when its file changes.
- A stale-file browser or a picker for which file to read. The command acts on
  the open item alone.
- Any change to the compact shell. The status bar does not render at or below
  the compact breakpoint, and the compact app bar is unchanged.
- Writing to the folder, resolving a conflict automatically, or replacing the
  elsewhere-edit signal and its "take the version on disk" control.
- Undo. A reload replaces the draft's text and the editor's undo history with
  the file's.
