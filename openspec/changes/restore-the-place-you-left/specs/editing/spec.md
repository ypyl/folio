# Spec Delta

## MODIFIED Requirements

### Requirement: An open page keeps its place across a save

While the user edits, the pane SHALL keep its scroll position across the refresh
that follows a save. It SHALL scroll back to the top only when a different page
opens, except that a page opened by a step along the session trail SHALL open at
the offset it was left at.

#### Scenario: Saving a scrolled page does not jump to the top

- **WHEN** the user edits near the end of a long page that is scrolled down and
  the save completes
- **THEN** the pane stays scrolled to the same position

#### Scenario: Switching pages scrolls to the top

- **WHEN** the user switches to a different page while scrolled down
- **THEN** the pane scrolls back to the top

#### Scenario: Stepping back shows the page where it was left

- **GIVEN** a long page scrolled down, and the user followed a reference from it
- **WHEN** the user steps Back to that page
- **THEN** the pane shows the offset it was left at

#### Scenario: The restored place fits a page that changed size

- **GIVEN** a page left scrolled near its end, since shortened by an edit
- **WHEN** the user steps Back to it
- **THEN** the pane scrolls as far as its content allows and shows the page
  without blank space below its last line
