# Proposal

## Why

The guided demo is the app's worked example of every feature, and the spec says
so: one guide page per capability, each one explaining a feature while the demo's
own content demonstrates it. Diagrams shipped in every build after the guide was
written, so the one page a newcomer reads never shows one. A reader who has never
seen the app has no way to learn from it that a fenced `mermaid` block draws.

## What Changes

- The demo gains a **Diagrams** guide page, written in the same voice and shape as
  the others: what a diagram is, a working fence the reader can edit, and what
  happens to the source when the caret enters it. The page demonstrates itself.
- The Welcome page's table of contents gains its entry, so the page is reachable
  from the demo's landing page the way every other chapter is.
- The page holds a fenced diagram that draws in the demo vault, so the reader sees
  a drawing without creating anything.
- The demo spec's guide list gains diagrams, and its "every content kind"
  requirement names the drawn diagram the page demonstrates.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `demo`: the requirement "The demo holds a worked example of every content kind"
  gains diagrams in the list of guide pages, as a capability a reader can see
  demonstrated rather than only described.

## Impact

- `src/demo/vault/pages/Diagrams.md` (new), `src/demo/vault/pages/Welcome.md` (one
  table-of-contents entry), `src/demo/content.ts` (the page is imported and
  listed), `src/demo/content.test.ts` (the guide list), and the demo's e2e
  journey (a step through the new chapter).
- No app code, no diagram code, and no dependency: the demo is Markdown, and the
  engine already draws a fence on any page.

## Non-goals

- Changing the diagram engine, its palette, its lazy loading, or how a fence
  renders on a slide.
- A demo asset, board, or journal day for diagrams. The page's own fence is the
  demonstration.
- Changing the tour, the Welcome page's other chapters, or their order beyond
  inserting the new entry.
- Adding a diagram to an existing guide page instead of a new chapter.
