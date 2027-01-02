# Changelog

What changed in Folio, newest first, grouped by the version that shipped it.
Generated from the commit history by `npm run changelog`, so an entry exists for
every `feat:` and `fix:` commit and for nothing else. The status bar's version
badge reads this file.

## Unreleased

## v0.116.0 (2027-01-02)

- open HTML vault files in the app

## v0.115.0 (2027-01-02)

- put the reload control before the page path

## v0.114.0 (2027-01-02)

- copy the open item's path from the status bar

## v0.113.0 (2027-01-01)

- spreadsheets open in every build

## v0.112.0 (2026-12-29)

- spreadsheets render more Excel formatting and stay read-only

## v0.111.5 (2026-12-27)

- untrusted vault content stays inert

## v0.111.4 (2026-12-23)

- a press on a rendered table shows its source

## v0.111.3 (2026-12-19)

- a click below a diagram lands on the line under the pointer

## v0.111.2 (2026-12-19)

- a selection can be replaced from inside it

## v0.111.0 (2026-12-19)

- the demo's guide has a spreadsheets chapter

## v0.110.0 (2026-12-19)

- open Excel workbooks in an in-app sheet view

## v0.109.0 (2026-12-09)

- the demo's guide has a diagrams chapter

## v0.108.2 (2026-12-09)

- the board editor and diagrams load in the shipped build

## v0.108.0 (2026-12-08)

- the agent tool surface is gone

## v0.107.0 (2026-12-08)

- a step back returns to the place you left in the page

## v0.106.0 (2026-12-01)

- the open page reloads from disk on request

## v0.105.0 (2026-11-29)

- an agent can ask what the user has open

## v0.104.0 (2026-11-29)

- the agent tool surface ships in every build

## v0.103.0 (2026-11-29)

- the agent surface gains add_task and tick_task

## v0.102.2 (2026-11-29)

- search answers off the main thread, so typing stays at frame budget

## v0.102.0 (2026-11-29)

- the elsewhere-edit signal ships in every build

## v0.101.0 (2026-11-29)

- an outside edit under a dirty draft is named on the bar

## v0.100.2 (2026-11-25)

- a board paste no longer borrows a page's diagram palette

## v0.100.0 (2026-11-24)

- mermaid diagrams ship in every build

## v0.99.11 (2026-11-24)

- an agent can create the page that is open

## v0.99.10 (2026-11-24)

- a keystroke no longer rebuilds the editor's seed

## v0.99.9 (2026-11-24)

- a save that fails is retried instead of waiting for the next keypress

## v0.99.8 (2026-11-24)

- a page that exists on disk is never opened blank and written over

## v0.99.7 (2026-11-24)

- a dropped file never replaces one that differs only in case

## v0.99.6 (2026-11-24)

- an edit made outside the app is not overwritten

## v0.99.5 (2026-11-24)

- the first press on a diagram opens its source

## v0.99.4 (2026-11-24)

- a reference below a diagram still opens

## v0.99.2 (2026-11-24)

- a start never costs the reader a stored folder

## v0.99.0 (2026-11-24)

- say what the app is loading

## v0.98.4 (2026-11-24)

- a page that opens on a diagram draws it

## v0.98.3 (2026-11-24)

- turning the diagram switch on draws the page already open

## v0.98.2 (2026-11-24)

- deploy Pages from a job after the build

## v0.98.0 (2026-11-24)

- draw a page's mermaid diagrams, in the page and in a presentation

## v0.97.4 (2026-11-23)

- never strand the app on its restoring state

## v0.97.2 (2026-11-22)

- tell a page with no file from a page that cannot be read
