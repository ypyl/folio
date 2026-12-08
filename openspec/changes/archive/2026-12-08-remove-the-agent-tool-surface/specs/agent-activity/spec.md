# Spec Delta

## REMOVED Requirements

### Requirement: An action taken on the user's behalf is recorded

When an action is performed on the user's behalf, the app SHALL record one entry
naming the action, the vault path it touched, what changed, and when. Recording
SHALL happen whether or not the path belongs to the page that is open, and SHALL
happen for every such action, not only the ones a surface shows.

**Reason**: Nothing performs an action on the user’s behalf once the tool surface is gone, so nothing can produce an entry.

**Migration**: The app’s own writes are still recorded in the session trace, which is where a review of what the app did already lives (ADR-0035).

### Requirement: An entry names the action, the path, and what changed

An entry SHALL carry the action's name, the vault-relative path, the time it
happened, and what changed in counts (the lines added and removed). It SHALL NOT
carry the page's new text.

**Reason**: Removed with the record it described.

**Migration**: None.

### Requirement: The record carries no page text

The record SHALL contain paths, action names, counts, and times only. It SHALL
NOT contain page or board text, draft content, or any file's bytes, in memory or
in the trace file it mirrors into.

**Reason**: Removed with the record. The trace’s own requirement that it holds no page text stands, and it is where throwaway text would have leaked.

**Migration**: None.

### Requirement: The record is session-scoped and bounded

The record SHALL cover the current session only, SHALL be discarded when the app
reloads, and SHALL be bounded so a long session's record stays small: past its
cap the oldest entries SHALL be dropped. The record SHALL NOT be written to the
vault beyond the trace file it mirrors into, and the trace file SHALL keep its
own seven-day pruning.

**Reason**: Removed with the record it bounded.

**Migration**: None.

### Requirement: The status bar offers the record behind a disclosure

At viewports wider than the compact breakpoint, the status bar SHALL carry one
control that reports whether its panel is open and shows how many actions the
session recorded, and SHALL open, on activation, a panel anchored above the bar's
trailing edge listing the entries newest first. Each row SHALL name the action,
the path, and the time, and activating a row SHALL open the page it names. An
ordinary dismissal SHALL close the panel: a second activation, a pointer press
outside it, `Escape`, or the shell losing focus. Opening or closing the panel
SHALL NOT write to the vault or to any stored preference.

**Reason**: A control whose producer is gone could only ever read `agent: 0` and open a panel saying “No agent actions this session”, which claims to show work the app can no longer do.

**Migration**: The bar’s trailing edge holds the version badge alone. No vault file and no browser preference depends on the control.
