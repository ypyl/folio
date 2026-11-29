# Spec Delta

## MODIFIED Requirements

### Requirement: The status bar shows the open page's path and save state

An open page SHALL show its file path in the status bar as a breadcrumb of
non-interactive segments with the extension kept on the last, purely
informational and showing the path its first save would create even before the
file exists. The status bar SHALL also report the save state: nothing while the
page is clean, "Unsaved changes" while it has unsaved edits, "Saving…" while a
save is in flight, and "Save failed" when the latest save failed. The status
SHALL stay visible, outside the pane's scroll region.

While the gate that ships it is on, a page whose unsaved edits started from
text the file no longer holds SHALL report "Edited elsewhere" instead of
"Unsaved changes": the folder's refresh found the file changed under a dirty
draft. The label SHALL be a control whose activation replaces the unsaved
draft with the file's text, and the page then reads clean. The signal SHALL
clear without an activation once the draft's saved text matches the file again,
so a save that lands keeps the user's own text without a stale warning.

#### Scenario: The file behind the title is shown

- **GIVEN** a vault file in a nested folder
- **WHEN** the user opens that page
- **THEN** the status bar shows a breadcrumb of the file's path, each segment
  inert

#### Scenario: A page with no file yet shows its would-be path

- **WHEN** the user opens a page that has no file yet
- **THEN** the status bar shows the path that page will be saved under

#### Scenario: The path group is empty without a page

- **WHEN** no page is open, the folder is still loading, or search results are
  shown
- **THEN** the status bar shows no path

#### Scenario: The save lifecycle shows through

- **WHEN** the user types, then pauses, and the save succeeds
- **THEN** the status bar shows "Unsaved changes", then "Saving…", then clears

#### Scenario: The save status never scrolls away

- **WHEN** the user scrolls a long page while a save is in flight
- **THEN** the "Saving…" status stays visible

#### Scenario: An edit made elsewhere is named

- **GIVEN** the gate on, a page open with unsaved edits, and the file changed
  by another tab or tool
- **WHEN** the window regains focus and the folder is read again
- **THEN** the status bar shows "Edited elsewhere" instead of "Unsaved changes"

#### Scenario: Taking the file's text

- **GIVEN** the status bar shows "Edited elsewhere"
- **WHEN** the user activates the label
- **THEN** the open page shows the file's text, and the save state reads clean

#### Scenario: Keeping one's own text

- **GIVEN** the status bar shows "Edited elsewhere"
- **WHEN** the user keeps typing and the save lands
- **THEN** the signal clears, and the file holds the user's own text

#### Scenario: The gate off shows and does nothing

- **GIVEN** the gate off, a page open with unsaved edits, and the file changed
  by another tab or tool
- **WHEN** the window regains focus and the folder is read again
- **THEN** the status bar shows "Unsaved changes", and no control appears
