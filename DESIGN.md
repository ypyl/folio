# Folio Design Language

Folio's visual identity is the **Kami design language** (ADR-0011). Kami's whole
aesthetic compresses into one sentence:

> **Warm parchment canvas, ink-blue accent, serif carries hierarchy, avoid cool
> grays and hard shadows.**

Kami is a constraint system for paper documents (a "design system for paper,
not a UI framework"). Folio manages exactly that: a folder of Markdown paper.
The design language makes the UI feel like the folder of paper it manages, not
a generic SaaS app.

Source of truth: [Kami's `design.md`](https://github.com/tw93/Kami/blob/main/skills/kami/references/design.md).
This document is Folio's adapter: what applies, what the tokens are, and what
has been explicitly deferred. When in doubt, copy Kami's answers before
inventing new ones.

---

## The one-sentence aesthetic, decoded

| Element | Meaning for Folio |
|---|---|
| Warm parchment canvas | Page background is warm paper (`#f5f4ed`), never pure white |
| Ink-blue accent | `#1B365D` is the *only* chromatic color. Everything else is warm neutral |
| Serif carries hierarchy | Headings do the hierarchy work — see "Typography" below (deferred) |
| Avoid cool grays and hard shadows | Every gray has a yellow-brown undertone; surfaces are flat |

---

## Tokens

### Brand (the only chromatic color)

| Token | Hex | Use |
|---|---|---|
| `--brand` | `#1B365D` | Ink blue. The only accent. App icon background, theme color, CTAs, active states |
| `--brand-light` | `#2D5A8A` | Brighter variant for details on dark surfaces |

**Rule**: ink-blue covers ≤ 5% of any surface. More than that is ornament, not
restraint.

### Surfaces

| Token | Hex | Use |
|---|---|---|
| `--parchment` | `#f5f4ed` | Page background — warm cream, the emotional foundation. **Never pure white** |
| `--ivory` | `#faf9f5` | Quiet filled container (brighter than parchment) |
| `--inline-code-bg` | `#f0eee6` | Screen code surface — inline pills and fenced-block panels, one warm-gray step darker than parchment |
| `--warm-sand` | `#e8e6dc` | Interactive surface (secondary buttons) |
| `--dark-surface` | `#30302e` | Dark-theme container — warm charcoal |
| `--deep-dark` | `#141413` | Dark-theme page background — not pure black, slight olive undertone |

**Banned**: `#ffffff` as a surface. `#f8f9fa` / `#f3f4f6` and any cool-gray
surface.

### Text — four levels, no fifth

| Token | Hex | Use |
|---|---|---|
| `--near-black` | `#141413` | Primary text — deepest, warm olive undertone |
| `--dark-warm` | `#3d3d3a` | Secondary text, table headers, links |
| `--olive` | `#504e49` | Subtext — descriptions, captions |
| `--stone` | `#6b6a64` | Tertiary — dates, metadata |

**Mnemonic**: every gray has a yellow-brown undertone. In `rgb()`, warm gray
is R ≈ G > B. Cool gray is R < G < B or R = G = B (neutral). A gray that fails
the mnemonic is off-palette, not a shade.

### Borders

| Token | Hex | Use |
|---|---|---|
| `--border` | `#e8e6dc` | Primary border — section dividers, table grid, controls |
| `--border-soft` | `#e5e3d8` | Secondary border — row separators, subtle dividers |

### Chromatic tints (derived from ink-blue over parchment)

| Token | Hex | Use |
|---|---|---|
| `--chip-bg` | `#E4ECF5` | Default reference chip swatch |
| `--brand-tint` | `#EEF2F7` | Lightest fill, when a chip must recede |

Use the token, never a hand-mixed `rgba()`. A tint outside these two is a new
token.

### The one sanctioned exception

The "no second chromatic color" rule has exactly one approved exception (from
Kami's changelog template): a warm warning tint for breaking-change badges.

| Token | Hex |
|---|---|
| `--breaking-bg` | `#f0e0d8` (muted warm peach) |
| `--breaking-fg` | `#8b4513` (warm brown) |

Both values are warm-toned (R > G > B). Any other off-token color is a
violation; do not add a second semantic accent. Folio uses the tint in exactly
two places: the breaking-change badge from Kami's changelog template, and the
unsupported-browser warning on the brand screen. No other use is allowed.

---

## Rules in force

These are hard constraints. Violations are scope/convention issues, not
stylistic preferences.

1. **One chromatic color.** Ink-blue is the only accent. No second hue. (One
   sanctioned exception above.)
2. **Warm paper, never pure white.** Surfaces use parchment `#f5f4ed`; pure
   `#ffffff` is banned as a surface.
3. **Warm grays only.** Any gray has a yellow-brown undertone; cool blue-grays
   (`#f8f9fa`, `#f3f4f6`) are banned.
4. **Flat surfaces, whisper shadows.** No hard drop shadows or gradients on
   surfaces. A whisper shadow is reserved for elements that physically float:
   dialogs, popovers, tooltips. It is never used to make an ordinary card look
   more important.
5. **Restraint over ornament.** A detail stays only if it communicates
   something. Run the deletion test: if hiding a line preserves meaning and
   grouping, delete it.
6. **Subtractive decoration.** Do not stack a brand line, fill, radius, and
   border on the same component. A line earns its place only when it separates
   content regions, encodes state, or carries a data relationship.
7. **4px spacing base.** Space on a 4px grid (`xs` 2–3, `sm` 4–5, `md` 8–10,
   `lg` 16–20, `xl` 24–32, `2xl` 40–60). Proximity law: the gap *under* a
   heading must be clearly smaller than the gap *above* it (2x or more) — a
   heading belongs to what follows.
8. **Radius: screen surfaces.** Print keeps 2–6pt; screen surfaces may use 8px
   and up (Kami lets `landing-page.html` set its own scale). Never use radius
   alone to create emphasis.

---

## Components (applied to a screen app)

Kami's component recipes, with the screen conventions from Kami's landing-page
template.

### Surfaces / cards

A lifted surface is carried by the fill, not an outline: `--ivory` against
`--parchment` is the whole gesture. Do not add a closed hairline border around
a filled card.

### The brand screen

The no-folder screen is a hero, then the actions it offers, then a row of facts,
then a footer — in that order, in one centered column on `--parchment`. The
headline carries the hierarchy: 20px/600 `--near-black`, with the mark held at
72px so the logo is identity rather than the loudest thing on the screen. The
introduction is one sentence in `--dark-warm`, and the actions the screen offers
sit directly under it, so a returning user never reads the facts to act.

The facts are label/detail pairs — 13px/600 `--near-black` over 12px `--stone` —
laid out as three columns (`repeat(auto-fit, minmax(140px, 1fr))`, 460px cap)
that collapse to one column without a media query. They carry no icon, no fill,
no border, and no divider: a chip would only restate the label beside it. The
footer closes the screen at 12px `--stone`: the tour pointer, which names the
guided demo and the rail control that starts the tour, and the issue-reporting
line. The pointer appears above the compact breakpoint only, where the tour
exists, and it is a sentence rather than a control, because the tour is opened
from the demo's rail and never from here.

The pane scrolls rather than clips, and centers on an inner wrapper's
`margin: auto` — `justify-content: center` cuts the first band off once the
content is taller than the pane.

### The rail's bottom slot

The rail's bottom group holds the prerelease switch followed by one slot
control, kept at the rail's bottom edge however many folders are listed. The
prerelease switch is a 40px flask control on the search trigger's surface,
48px on the compact shell, tinted `--brand-tint` with a `--brand` border and ink
while pressed; it reports its state with `aria-pressed` and writes no vault
file. The slot control depends on the vault: while the guided demo is the active
folder, and only above the compact breakpoint, it holds the `?` that starts the
tour; in every other state it holds the feedback link out to the project's
new-issue page. A real folder's rail has no tour control at all.

Both take the same surface (hairline `--border`, `--ivory` fill, `--dark-warm`
ink) and the rail's 40px box, 48px on the compact shell, so the slot never
changes shape when it changes hands. The tour control is the `?` at 18px, like
the rail's other text glyphs; the feedback control is a 20px speech bubble drawn
in the search trigger's stroke style, 24px on the compact shell. Brand tint and
brand ink on hover, the standard focus ring. The feedback control is an anchor
rather than a button, because it opens another origin in a new tab.

### The board canvas

A whiteboard's canvas is the app's parchment, not the editor's white: a board
with no background of its own opens on `--parchment` (`#f5f4ed`). Rule 2 holds
inside the canvas too, so a new board is never the one pure-white surface in a
warm-parchment app. The value lives in the board's own scene, so a board that
already names a background — saved earlier, or changed with the editor's own
picker — keeps it.

The editor's chrome around the canvas is the app's as well: the toolbar,
islands, menus, dialogs, and inputs take the ink-blue accent, the warm
ivory/parchment surfaces, warm lines and text, the whisper shadow, and the app's
interface font, so a board does not read as a foreign app pasted into the pane.
The scope is the palette. The editor's layout, tool icons, canvas rendering, and
hand-drawn drawing fonts are its own and are left alone.

The canvas's crosshair cursor is the app's too: for the drawing tools it is an
ink-blue cross with a light halo, not the platform's crosshair, whose colour the
app cannot set. The editor's own cursors — the hand's grab, the eraser's circle,
the laser's — stay as they are.

### The HTML view

An HTML file's document is drawn by the embedded `@ypyl/openhtml` viewer in a
sandboxed frame that fills the main pane. Its content keeps the styles the file
carries; the viewer's own status bar, zoom controls, and search bar keep the
package's neutral light chrome. They are not mapped onto Folio's tokens yet:
the package exposes no theme API, so the view adopts its own light surfaces and
does not change the app's. The viewer loads lazily with its chunk and is not
part of the offline install.

### The sheet view

A spreadsheet's grid, tabs, and chrome are drawn by the embedded `@ypyl/opencell`
viewer in the main pane. Its Mantine variables are scoped to the sheet host and
mapped onto the app's tokens — `--parchment` body, `--ivory` and `--warm-sand`
surfaces, `--near-black`, `--dark-warm`, and `--stone` ink, `--brand` and
`--brand-tint` accents, hairline borders, the interface font — and the viewer is
forced to the light colour scheme so a dark OS setting cannot recolour it. Its
selection outline maps to `--brand` in place of the library's inline blue. The
workbook's own cell styles and the library's layout stay as they are.

Mantine's bundled global reset styles `html`/`body`; it arrives with the lazy
sheet chunk, so a follow-up isolation stylesheet restores the app's own body
background, text colour, and font. Opening a sheet leaves the rest of the app
looking exactly as it did.

### Side panes are columns of bands

Both side panes — the left sidebar and the right meta panel — are columns of
bands. A band either sizes to its content (the sidebar's Journal section, the
meta panel's keyboard-shortcuts reference) or shares the pane's leftover height
with the other bands: `flex: 1 1 0` while open, with a floor of 120px so a short
window cannot collapse a listing to nothing, and exactly its summary row while
closed. A band's disclosure marker leads its summary — ahead of the label, the
way a tree draws it — so the row's trailing edge belongs to the controls the
section itself carries (the Journal row's Back, Forward, and Today). A listing that outgrows its band scrolls inside
that band's own body — it never grows the pane and never pushes another band's
summary out of reach. The pane itself scrolls only as a fallback, when even
the floors do not fit. Because surfaces stay flat, a band anchored to the
pane's bottom edge (the keyboard-shortcuts row) sits on the pane's own fill
rather than a shadow.

### Scroll regions

A scroll region the app owns reserves the lane its scrollbar will occupy, so
its content keeps the same width whether or not it is overflowing:
`scrollbar-gutter: stable` beside `overflow-y: auto`. Without it, content
reflows sideways every time it crosses the pane's or the band's height, in both
directions. The regions are the editor pane, the sidebar's Pages, Boards, and
Assets bodies, the meta panel's Backlinks, Forwardlinks, and References bodies,
the search results list, and the search dropdown.

A **row or band that spans the region** (a search result row, a group head, the
see-all row) reaches into the reserved lane so its fill and its hairline divider
run to the region's edge rather than stopping at the gutter: the region sets
`overflow-x: hidden` and gives those children `width: calc(100% + var(--row-reach))`
(32px), and the overshoot is clipped at the padding edge, so any platform's
scrollbar width is covered without a magic per-platform number. The row's text
stays inside the content box; only its background reaches.

A region that reserves the lane carries the app's own bar in it: a thin,
rounded, inset pill in `--stone`, shown for as long as the region can scroll
and absent while it cannot. Every such region repeats the recipe beside its
gutter declaration:

```css
.region::-webkit-scrollbar { background: transparent; }
.region::-webkit-scrollbar-track { background: transparent; }
.region::-webkit-scrollbar-thumb {
  background-color: var(--stone);
  border: 4px solid transparent; /* inset the pill within the lane */
  background-clip: content-box; /* paint only inside the transparent border */
  border-radius: 999px;
  min-height: 32px;
}
```

The recipe sets no `width` on `::-webkit-scrollbar`, so the lane keeps the
platform's own width and the reservation promises the content width it always
did. The thumb stays in that lane, so it never covers a character. Its
visibility is the region's own overflow and nothing else: a region with more
content than height shows it, a region that fits shows nothing, and neither the
pointer nor a scroll event decides. Do not gate it on hover or on scrolling,
and do not add a scroll listener for either; an overlay bar that floats over
the content is a `ScrollArea` component, a different and larger decision than
this rule.

Some regions reserve nothing. The two side panes are one kind: they scroll only
as a fallback while their accordion bodies own the scrolling, so a reserved lane
would sit empty on every ordinary window. The others are sized to their own
fixed extent, where a lane would shrink what they were sized for: the folder
rail (a 44px content box holding 40px controls) and an overlay popup such as a
code block's language list, whose width comes from its content. A region that
opts out of the lane opts out of the thumb too, and keeps the bar the platform
gives it.

`scrollbar-gutter: stable` reserves nothing where the platform draws its
scrollbars over the content rather than in a gutter, so this rule needs no
per-platform variant: it is a no-op on macOS and touch, and exactly the fix on
Windows and Linux. Where the platform ignores `::-webkit-scrollbar` and floats
its own bar, that bar is what scrolls the region and the app adds nothing.

### The status bar's recent changes

The status bar owns one disclosure: the version badge's recent changes, which
opens the floating surface described below.

The floating surface is a paper slip, not a dialog: ivory fill, no closed border,
8px radius, and the whisper shadow that rule 4 reserves for surfaces which float.
It hangs from its control's trailing edge and opens above the bar, so it covers
the editor's bottom corner and never the bar itself, and its width is fixed so a
long entry wraps instead of stretching the slip.

The heading stays put while the entries move: the panel is capped in height, the
list is the region that scrolls, and it carries the reserved lane and the stone
pill of the recipe above. The list is grouped by the version that shipped each
change. A group leads with `v<version>` at 12px/600 `--near-black` and the day it
landed at 12px `--stone` on the same row; its changes sit beneath at 13px
`--dark-warm` on a native marker in `--brand`, indented from the heading. The
version is what the eye lands on, and the date supports it. There are no badges,
links, or controls: the panel answers what changed and in which build.

### The status bar's path-group controls

The path group carries small controls at its edges, each a 20px square in
`--stone`, the bar's metadata ink, on no fill and no border. Each takes `--brand`
on hover and focus, like the crumb's own control, so the bar keeps one
interactive color and one focus ring. The glyph is decoration; the accessible
name says what the press does, and carries the same title, because a glyph this
small needs its meaning on hover. None ever shrinks: a long path ellipsizes its
file name instead of hiding a press.

The reload control leads the path group, before the crumb, and holds a `⟳` glyph
named **Reload \<file name\> from disk**, which says what the press reads. It
renders only while the open item is a page or journal day the folder holds a
file for. A page with no file yet, a board, an asset, the search results view,
and the no-folder state carry no reload control, so its presence is itself the
answer to "can this be reloaded?"

The copy control holds a `⧉` glyph and is named **Copy path \<path\>**. It
renders whenever the path group shows a path, for a page, journal day, board, or
asset alike, and copies the whole vault-relative path to the clipboard without
changing the page or the folder.

### Touch targets, type, and safe areas

The compact shell is the app's touch-sized surface, so this rule is about the
phone and only about the phone. Every control it shows is at least 48 by 48 CSS
pixels: the compact app bar's title, status line, and page-actions control, the
navigation bar's three destinations, the Journal row's Back, Forward, and
Today, the rail's
controls and a folder entry's close badge, the calendar's month controls and day
cells, the accordion summaries, a Files row, the right panel's rows and the
Contents disclosure and its own controls, the brand screen's actions, the search
spotlight's controls and rows, a menu's items, the shortcuts reference's chips,
and a presentation's controls. The minimum is a **target**, not a mark: a control
whose drawn mark must stay small (the close badge, the Contents chevron) keeps
the mark and carries the difference as a transparent hit area, so nothing about
the drawing, spacing, or row height changes. A calendar day cell is the one
width exception: its seven-column grid gives each cell 48px of height and the
pane's column share, which clears the 44px floor. A Files row is 52px tall, and
the navigation view keeps a row's box 16px from the trailing edge.

The phone's type follows one scale, not the desktop's print scale: 18px body
text, 17px list text, 15px secondary text, 16px calendar days, 13px section
labels, status text, and navigation labels, and no text below 12px. The editor is
18px with 24px headings; the wide window keeps its 15px surface. Icons on the
phone are 24px, so a 48px target does not hold a pointer-sized drawing. A Files
row is 56px tall.

The compact app bar names the view: a 64px bar above the content, an 18px
semibold title (the open item, the folder, "Details", or "Folio") with a 13px
save-state line under it, and the open page's actions at its trailing edge. It is
the phone's only status surface: the footer below the content is the navigation
bar, not a status bar, so the two never mix.

The compact navigation bar is the phone's footer: 64px plus the bottom safe-area
inset, three equal destinations (Notes, Page, Details), each the full bar height
and a third of its width, with a 24px icon and a 13px label. The shown
destination carries a 56 by 32 rounded active indicator in `--brand-tint` behind
its icon, with brand ink on the icon and label; the others carry no indicator
and tertiary ink. The indicator is the shape signal, so the state never rests on
colour alone. The whole segment is the target. The wide composition keeps its
status bar and its breadcrumb, save state, folder statistics, and version; no
navigation bar exists above the breakpoint.

A phone has no right-click, so **a press held on a row or a calendar day is the
context-menu gesture**: it opens the menu a right-click opens, and a press that
moves or is released early stays the tap it was. The menu opens on release, not
the instant the hold elapses, so the click that a release carries reaches
nothing. A page row still carries no visible trigger for its menu.

No control sits under a notch, a rounded corner, or the home indicator. The
shell pads itself with `env(safe-area-inset-*)` at every edge a bar touches,
which is why `viewport-fit=cover` is set: without it the insets report zero and
the padding silently does nothing. The shell also sizes itself to the visible
height (`100dvh` with `interactive-widget=resizes-content`), so the on-screen
keyboard shrinks the editor instead of covering the line being typed. These
rules belong to the compact composition as a whole; the desktop shell keeps its
pointer-sized controls, its smaller type, and its `100%` height.

When a stored folder is active with its permission pending, the brand screen
leads with `Continue with <name>`, because a phone's cold start otherwise costs a
trip through the rail and the picker's permission prompt. It is a named action,
not an automatic prompt: the browser requires a gesture, and the user needs the
context.

### Links

One link behavior across the whole app: brand color, no underline, hover
lightens. Do not add per-component underline or color exceptions; two special
cases drift into five. The contract cuts both ways: brand color on non-links
(FAQ questions, section titles) reads as clickable and misleads — non-link
headings stay near-black.

### Buttons

Two variants only:

| Variant | Background | Border | Text |
|---|---|---|---|
| `.btn-primary` | `--brand` | `--brand` | `--ivory` |
| `.btn-secondary` | `--warm-sand` | `--border` | `--dark-warm` |

Both: 8px radius, `8px 16px` padding. Hover on primary: `--brand-light`,
translateY(-1px).

### References / chips

Two tiers, both on registered tokens: default `--chip-bg` on `--brand` text;
recede `--brand-tint`. Solid hex only, no translucent backgrounds. Start pale;
"lightest solid wins most of the time."

### Lists

Native list markers, brand-colored. Do not fake a bullet with a `::before`
dash — that reads like AI default output, not editorial typesetting.

### Tasks

A GFM task item's marker is the platform's own checkbox, 14px, painted in
`--brand` through `accent-color`, on the text's baseline. It carries no chip, no
border, and no padding of its own: the space the marker was typed with stays the
item's gap, and the control never changes the line's height. A ticked item is
still an ordinary line of prose, so nothing else about it changes.

### Editor document

The prose column carries a symmetric reading gutter — 32px on both sides — so
the document keeps the same margin at either edge. There is deliberately no
control lane in the left margin: a page's structure is read from its headings,
not from controls drawn beside nested list items (ADR-0027).

A thematic break is ink, not a border: the rule a `---` draws is the palette's
tertiary ink (`--stone`) rather than the `--border` hairline, because a
warm-sand weight all but vanishes at 1px on parchment and a section break must
stay visible. It remains subordinate to text — a divider, not a heading — at the
same weight and margin it always had.

### Code

A fenced block is highlighted in place (ADR-0029): the fence and its language
are the Markdown text, and the block's content is coloured by the grammar the
opening fence names. One warm-gray fill — the same `--inline-code-bg` surface
inline code carries, no border, 8px radius — marks the block out from the
prose, so a block reads as a single surface rather than narrower boxes behind
its text. Syntax highlighting uses existing tokens only: keyword `--brand`,
comment `--stone`, string `--olive`, number `--dark-warm`, function/class
`--near-black`. The mapping lives in `src/editor/codeHighlight.ts` (hex values
mirror the tokens above, so the two must not drift); a fence with no language
stays monochrome.

### Diagrams

A fenced `mermaid` block reads as its drawing at rest and as its source at the
caret, the way a table and an image already do. The drawing takes the width it is
given: one wider than the pane scales down to fit and never scrolls sideways. It
sits on the page's own surface — no fill, no border, no radius — because a
diagram is content the page drew, not chrome over it, and one marks itself apart
from the prose by being drawn rather than by a frame.

Colours are the same tokens as everything else: brand lines and borders,
brand-tint fills, warm ink, parchment behind the labels, the interface font. They
are mapped into the engine's own theme variables in `src/editor/diagrams.ts`
(hex values mirror the tokens above, so the two must not drift), so a drawing
cannot become the one foreign surface on the page. While a drawing is on its way
the box keeps a placeholder's height, so the prose below it does not jump when the
drawing lands. While it is on its way the box holds the app's loading placeholder
— the same warm fill and single pulse every other wait uses, at the box's own
height — so a wait reads as work rather than as a gap. A source the engine
refuses reads as its own text, kept under one line in `--stone` saying it could
not be drawn.

### Search match

Opening a search result locates the match: **every block holding one is framed**
with a 1px `--brand` edge around its whole extent — every line of the block,
from its start line through its last non-blank line — and the first match's
block is the one scrolled into view. The frames are identical; nothing marks the
scrolled-to one apart from the scroll. They stay until a later locate replaces
them, or until `Escape` clears them (`.folio-search-hit`, with
`.folio-search-hit-first` and `.folio-search-hit-last` carrying the horizontal
edges). Escape yields to any surface that already claims it, and a cleared page
stays unmarked when it is opened again until the next locate. They do not fade,
and an edit does not clear them: each belongs to the block it found, so it stays
with that text.

The frame is drawn with inset `box-shadow` on a positioned overlay, never a
border or a fill: a border grows the line's box, which would move the text and
re-wrap a long line, and the mark may not reflow the page. The overlay is what
keeps the edges whole over a fenced block's fill, and it is inset a little past
the line so the text has room. A table's frame is an `outline` on the table
widget itself (`.folio-table-framed`), because a replaced table has no line to
carry it. Both are presentational — they never enter the page or the file. A
result whose match is only in the page title opens with no mark.

### Search result rows

A result row shows a snippet for **every place** the query occurs in the page,
not only the first. A run of nearby matches is one snippet covering them, each
snippet carrying one line of context on each side of the matches it covers, and
matches far apart are separate snippets. A snippet after the first is divided
from the one above it by the same `--border-soft` hairline that separates result
rows, so a divider means one thing in the dropdown whether it separates results
or the places inside one; the divider is inset to the snippet's width, because
it sits inside the row body's own padding. The row is never clamped: a
`-webkit-line-clamp` cuts from the top, and a snippet is anchored on its
matches, so a clamp would hide the second match of a two-match snippet. Height
is bounded by how many snippets the row shows, not by a clamp.

How many it shows is the surface's budget: the dropdown shows two, the results
view five, because the dropdown is a launcher and the view is the survey
surface. Past the budget the row ends with a plain `+N more on this page` line,
where N counts the occurrences not shown (not the snippets), because that is the
number the row is being read for. It is plain text, never a control: the row is
already a button. A page with one match shows one snippet and no note.

The row still stands for the **page**: it appears once however many times it
matches, and the counts around it — the see-all total, the results view's match
count — count pages, not occurrences. The snippets are the row's view of the
matches; the frames above are the page's. They are allowed to differ in number.

### Match case toggle

The search field carries one mode control at its trailing edge, outside the
input's own box: a 30px square `Aa` button, `--stone` ink at rest, `--brand` ink
on a `--brand-tint` fill while pressed, the clear `×`'s `--warm-sand` hover and
the app's focus ring. It carries the accessible name **Match case** and
`aria-pressed`, and the glyph itself is decoration. It is disabled while the
vault is unusable, like the input. The clear `×` stays over the input's right
edge, so the toggle never shares its space; the label is words in the
accessible name and letters on screen, because a search field already taught
this convention. Pressing it leaves the caret in the input: it changes the
rule, not the query.

### Pin star (row icon + status-bar toggle)
The pin toggle lives in the **status bar's leading corner**, before the
file path — a 24px square button showing a 14px star: filled `--brand`
(ink-blue) when the open page is pinned, outline `--stone` otherwise.
Disabled state (journal day, unmaterialized page, results view) is a dimmed
down-level star; the button carries `aria-pressed`, the glyph is
`aria-hidden`.

In the Pages list, a page that holds a reminder rule carries a **small bell** at
the row's trailing edge: no fill, no chip, `--stone` ink, 12px, in the slot the
kind badges (`b`/`a`) use for boards and files. It is a status mark, not a
control, and never a second chromatic color (Kami rule); the row's accessible
name stays the page's name, and the row menu's `Remove reminder` item is where
assistive technology reads the same fact.

In the Pages list, pinned rows are marked by the **row's own style** — a
bolder, near-black title (plus `data-pinned`) — never an icon or extra
control. A second chromatic color must not appear (Kami rule); the status
bar's star glyph is `src/components/StarIcon.tsx`.

### Tables

A table reads as a table: a 1px `--border` grid and frame around every cell, a
`--warm-sand` fill behind the header row's muted uppercase labels, content-sized
columns (no `table-layout`), and symmetric cell padding (6px vertical, 10px
horizontal). The grid is information — it is what makes a table legible as a
table — so the editorial style it replaces (no frame, no vertical rules, row
rules only) is dropped. No radius and no second line weight: the body is
border-only, the header adds a fill.

An empty cell keeps a column floor (`min-width: 5rem`), so a table the user has
just inserted still has columns wide enough to aim a press at. The grid draws
every cell's edge, so an empty cell needs no marker of its own.

A table that begins a page keeps a 16px top margin, where every other first
block has its top margin zeroed. The table's column handle is drawn above its
first row, and the pane clips at its top edge, so the table needs that room for
the handle to be inside the pane and pressable. The room is space, not content:
nothing about the page's Markdown changes. See `keep-table-handles-reachable`.

While the caret is in a table, the table carries a compact strip at the caret's
row: two controls, **Delete row** and **Delete column**, drawn as the handle's
chip (ivory, hairline border, stone ink, brand on hover), one press each. It is
Folio chrome over the table block, never content, and it is the visible pointer
path to the deletions the `Mod-Alt-d` and `Mod-Alt-Shift-d` chords also perform.
A table the caret is not in carries no toolbar: the strip is editing state, like
the caret itself.

### Images

A vault image reads at the pane's width: an image wider than the pane scales
down to it, a narrower one keeps its own size (`max-width: 100%` never
stretches), and the aspect ratio is the image's own. There is no floor — a
small image stays small.

One control, in the image's **top-left** corner: the table handle's recipe, an
18px ivory chip with a hairline border, that expands the image to its own size
and collapses it back. Left, not right, so an image wider than the pane keeps
its own control on screen once expanded, without scrolling to it. It appears
when the pointer is over the image or the control has keyboard focus, and stays
visible while the image is expanded. At the compact breakpoint it is absent: a
phone has no pointer to hover it out with, and an image expanded past the pane
could only be panned sideways, so the fitted size is the only size a phone shows.
Only an image that resolved from the vault has one, and the state is presentation
only: nothing about it reaches the Markdown. A remote image is neither fitted nor
given a control (`fit-vault-images-to-pane`).

### Keyboard focus

Use a visible `outline` for keyboard focus. Re-verify foreground/background
contrast in hover and focus states, not just resting.

---

## Typography — intentionally NOT adopted (yet)

ADR-0011 explicitly defers Kami's typography:

> Kami's serif-first, print-tight type scale is for documents; the app UI
> remains a screen UI. If the app later adopts the full Kami type system, that
> is a separate ADR.

Kami's typography rules (for reference only, **not in force** in Folio today):

- One serif family per page for headlines and body; `--sans` equals
  `--serif`; a distinct sans only for genuine UI chrome
- Weights: serif body 400, headings 500 — no synthetic bold (600/700), no
  black/thin
- Tight headlines 1.1–1.3, dense body 1.4–1.45, reading body 1.5–1.55
- Screen scale ≈ print pt × 1.33, minimum 12px
- Ladder discipline: sizes land on the scale, never between its steps
- Body letter-spacing 0; tracking only for short labels and overlines

If you feel the app needs serif display type, a type scale, or letter-spacing
treatments, propose it as a new ADR rather than silently importing Kami's
print scale.

---

## Current adoption status

| Surface | Status |
|---|---|
| PWA icon (prism mark) | Done — ADR-0011 |
| Manifest `theme_color` `#1B365D`, `background_color` `#f5f4ed` | Done — `vite.config.ts` |
| `<meta name="theme-color">` `#1B365D` | Done — `index.html` |
| In-app UI tokens (`src/index.css`) | **Not migrated.** Still the Vite template defaults (purple accent, cool grays, white background — all violations). Migration is a future change |

### The prism mark (icon)

Ink-blue rounded square, a parchment diamond (the paper), and an ink-blue page
with parchment text lines and a folded corner. The diamond and crosshair evoke
indexing and organization — the vault's in-memory index (ADR-0004) — while the
parchment registers warmth and "paper", not "cloud app". Source:
`public/folio-mark.svg`.

---

## References

- ADR-0011: Adopt the Kami design language
- [Kami design system (upstream, full text)](https://github.com/tw93/Kami/blob/main/skills/kami/references/design.md)