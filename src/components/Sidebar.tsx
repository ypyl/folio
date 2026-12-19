import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ForwardedRef,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react'
import { Accordion } from './Accordion'
import { JournalCalendar } from './JournalCalendar'
import { RowContextMenu } from './RowContextMenu'
import { useLongPress } from './longPress'
import { COMPACT_ROW_STRIDE, ROW_STRIDE, windowPieces } from './pageWindow'
import { useCompact } from '../compact'
import type { Page } from '../page'
import { isReferenceable } from '../vault/parse'
import { localDayString } from '../vault/index'
import type { Recurrence } from '../vault/reminders'
import { describeSchedule, RECURRENCES, RECURRENCE_LABELS } from './recurrences'
import { writeDragRef } from './dragRefs'
import styles from './Sidebar.module.css'

/** One row in the sidebar's single Files listing (merge-sidebar-sections).
 *  The kind is the row's contract: a page row navigates, a board row opens the
 *  board editor, and an asset row opens the file (ADR-0021, ADR-0024). `pinned`
 *  is page-only; App bakes it in from the index's pins. Labels are precomputed
 *  by App (page title, board path inside `boards/`, asset path inside
 *  `assets/`), so the sidebar stays a renderer. */
export type SidebarRow = {
  kind: 'page' | 'board' | 'asset'
  path: string
  label: string
  pinned?: boolean
}

/** The sidebar's imperative surface (the status-bar locate requirement): App
 *  asks the listing to bring the open page's row into view and focus it, or the
 *  calendar to show and focus the open day, so the request reaches the pane
 *  without a prop that would re-render it. */
export type SidebarHandle = {
  revealActive: () => void
  locateDay: (date: string) => void
}

/** One listing's scroll geometry (add-history-navigation D5): what
 *  `windowPieces` needs, and nothing about which listing it is. */
type ListView = { scrollTop: number; viewportHeight: number; listTop: number }

/** Before anything is measured — a collapsed section, or a first render — the
 *  head of a listing is drawn: a zero-height viewport is exactly that. */
const UNMEASURED: ListView = { scrollTop: 0, viewportHeight: 0, listTop: 0 }

/** Where the listing sits inside its own scroll body: the body scrolls, the
 *  list inside it does not. */
function measureList(body: HTMLElement | null, list: HTMLElement | null): ListView {
  if (!body || !list) return UNMEASURED
  return {
    scrollTop: body.scrollTop,
    viewportHeight: body.clientHeight,
    listTop: list.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop,
  }
}

/** The listing's own spacer convention, as a predicate: nothing to re-window
 *  when neither the scroll position nor the measurable box moved. */
function sameView(a: ListView, b: ListView): boolean {
  return (
    a.scrollTop === b.scrollTop && a.viewportHeight === b.viewportHeight && a.listTop === b.listTop
  )
}

// A 24-viewBox chevron for the session navigation on the JOURNAL row (moved here
// from the status bar by move-nav-controls-to-the-sidebar). aria-hidden: the
// control's accessible name says which way it goes, so the glyph is decoration.
function ChevronIcon({ direction }: { direction: 'back' | 'forward' }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={styles.navIcon}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={direction === 'back' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
    </svg>
  )
}

// Receives row data via props (design decision 3): components never import the
// vault directly, so the index can swap per folder at App only. Rows are keyed
// and tracked by vault-relative path, not object identity - the index re-derives
// them on every refresh.
//
// The sidebar is two bands (merge-sidebar-sections): the Journal section, sized
// to its content, and the Files section, one listing of the vault's pages,
// boards, and assets that scrolls inside its own body. The Journal section's
// summary row also carries the session navigation — Back, Forward, and Today —
// so the app's session controls ride the row that answers "which day is it"
// (put-nav-controls-on-the-journal-header), and a collapsed calendar leaves
// them in place. Every section summary is always in the document, so nothing
// can be buried below a long listing.
//
// Memoized so a keystroke in the open page does not re-create a row element per
// row (add-page-history, design D8, AGENTS.md: the keystroke budget). The memo
// only bails while every prop keeps its identity, so App must keep this
// inventory referentially stable:
//   rows           - useMemo on graph/pins identity (App builds and orders it)
//   journalEntries - useMemo on graph identity
//   onSelect / onOpenAsset / onOpenBoard - useCallback reading only what they need
//   onBack / onForward / onToday - useCallback (the app's trail and day handlers)
//   activePath, hasVault, loading, todayTick, collapsed, canBack, canForward,
//   canToday - primitives
// A new prop that is rebuilt on every render silently disables this, so
// re-run the change's measurement when this list changes.
export const Sidebar = memo(
  forwardRef(function Sidebar(
    {
      rows,
      journalEntries,
      activePath,
      onSelect,
      onOpenAsset,
      onOpenBoard,
      onFavorite,
      onPresent,
      reminderTarget = null,
      reminderRules,
      today = localDayString(new Date()),
      onRemind,
      onRemoveReminderFor,
      canBack = false,
      canForward = false,
      onBack,
      onForward,
      canToday = false,
      onToday,
      hasVault,
      loading = false,
      todayTick = 0,
      collapsed = false,
    }: {
      /** The vault's non-journal files in listing order: pages (pinned then
       *  recency), then boards, then assets (merge-sidebar-sections). App orders
       *  and memoizes this array; the sidebar renders it as given. */
      rows: SidebarRow[]
      journalEntries: Page[]
      activePath: string | null
      onSelect: (path: string) => void
      /** Activate an asset row: open the file (ADR-0021). An asset row never
       *  navigates, so this is the whole of what a click does. */
      onOpenAsset: (path: string) => void
      /** Activate a board row: open the board editor in the main pane
       *  (add-whiteboards). */
      onOpenBoard?: (path: string) => void
      /** The trail has an entry before/after the open page; the JOURNAL row
       *  leads with Back and Forward (put-nav-controls-on-the-journal-header). */
      canBack?: boolean
      canForward?: boolean
      /** Step one entry along the session trail (history). */
      onBack?: () => void
      onForward?: () => void
      /** The current day's journal can be opened (a usable vault). */
      canToday?: boolean
      /** Opens the current day's journal; the handler lives in App, so the open
       *  is an ordinary navigation. */
      onToday?: () => void
      /** Favorite or unfavorite a page (add-row-context-menu): the row menu's
       *  first item, acting on the row's own path. App owns the favorite store. */
      onFavorite?: (path: string) => void
      /** Present a page (add-row-context-menu): the row menu's second item. App
       *  opens the page first when it is not already open. */
      onPresent?: (path: string) => void
      /** The open page's name, the target of a reminder set from a day menu
       *  (add-reminders). Null when no page is open or a board is open, which
       *  makes the day menu offer no reminder items. */
      reminderTarget?: string | null
      /** Every rule, by its page's lowercased name
       *  (remove-reminder-from-the-page-row). App memoizes it on the rules, so a
       *  page row's menu answers "has a reminder" and names the schedule it would
       *  delete with one lookup (name-the-schedule-in-remove-reminder). */
      reminderRules?: ReadonlyMap<string, { recurrence: Recurrence; anchor: string }>
      /** The local day as `YYYY-MM-DD`. A day before it offers no reminder
       *  items (disallow-past-reminder-days); a test can pin it. */
      today?: string
      /** Set a reminder for the open page, anchored on `date` (add-reminders).
       *  App writes it immediately, or asks before replacing an existing rule
       *  (confirm-replacing-a-reminder). */
      onRemind?: (date: string, recurrence: Recurrence) => void
      /** Remove the rule of the page a row belongs to
       *  (remove-reminder-from-the-page-row), whether or not it is open. */
      onRemoveReminderFor?: (path: string) => void
      /** A folder is open and indexed; gates the journal calendar and the Files
       *  section's empty state. */
      hasVault: boolean
      /** The active folder's index is building (indexing-loading-state). */
      loading?: boolean
      /** Bumped by App when the JOURNAL row's Today is activated, so the
       *  calendar re-anchors even when today is already the open day
       *  (put-nav-controls-on-the-journal-header). The re-anchor is bounded: the
       *  counter changes only on activation, never on the typing path. */
      todayTick?: number
      /** The sidebar is folded away (add-collapsible-sidebars). The pane stays
       *  mounted so its accordion state survives, and `display: none` takes its
       *  box (and its descendants' focusability) out of the layout. */
      collapsed?: boolean
    },
    ref: ForwardedRef<SidebarHandle>,
  ) {
    // One windowed listing, one measured body (merge-sidebar-sections). The aside
    // is watched, not measured: its children are the bands whose height the flex
    // split changes when a section opens or closes.
    const asideRef = useRef<HTMLElement | null>(null)
    const bodyRef = useRef<HTMLDivElement | null>(null)
    const listRef = useRef<HTMLUListElement | null>(null)
    const journalRef = useRef<HTMLDetailsElement | null>(null)
    // A locate request on its way to the calendar (focus-the-journal-day-in-the-
    // calendar). The counter makes a repeat request for the same day act again;
    // the request is state rather than a direct call because the Journal section
    // has to be open before anything inside it can take focus.
    const [locate, setLocate] = useState<{ date: string; tick: number } | null>(null)
    const [view, setView] = useState<ListView>(UNMEASURED)
    // The listing's row height is a media query's decision (a touch-sized row at
    // the compact breakpoint) and the windowing arithmetic needs the same
    // number, so the breakpoint is read here as well as in the stylesheet that
    // draws the row (make-the-app-usable-on-a-phone).
    const compact = useCompact()
    const rowStride = compact ? COMPACT_ROW_STRIDE : ROW_STRIDE

    const measure = useCallback(() => {
      const next = measureList(bodyRef.current, listRef.current)
      setView((prev) => (sameView(prev, next) ? prev : next))
    }, [])

    // One recompute per frame at most: a scroll fires far faster than the window
    // can meaningfully change, and the flag (rather than the frame id) survives a
    // synchronous `requestAnimationFrame` implementation such as a test's stub.
    const pending = useRef(false)
    const onScroll = useCallback(() => {
      if (pending.current) return
      pending.current = true
      requestAnimationFrame(() => {
        pending.current = false
        measure()
      })
    }, [measure])

    // The band above the listing opens, and the calendar changes month, without
    // re-rendering this component, so the bands' boxes are watched rather than
    // assumed. A band's height comes from the flex split and never from its
    // content — the listing scrolls inside it — so watching it cannot feed back
    // into another measure.
    useEffect(() => {
      const container = asideRef.current
      if (!container || typeof ResizeObserver === 'undefined') return
      const observer = new ResizeObserver(() => measure())
      for (const child of container.children) observer.observe(child)
      return () => observer.disconnect()
    }, [measure])

    useLayoutEffect(() => {
      measure()
    }, [measure])

    // The open item's row — page or board — must stay rendered and marked, so the
    // single window is given the active index across all kinds (design D5). An
    // asset is never active. `findIndex` is a linear pass over the already-built
    // array, off the keystroke path.
    const activeIndex = useMemo(
      () => rows.findIndex((row) => row.path === activePath),
      [rows, activePath],
    )

    const pieces = useMemo(
      () => windowPieces({ total: rows.length, ...view, stride: rowStride, keep: activeIndex }),
      [rows.length, view, activeIndex, rowStride],
    )

    // The page-row context menu (add-row-context-menu, row-context-menu spec):
    // which row it belongs to, where it was invoked, and the row element focus
    // returns to. Local, and it changes only when the menu opens or closes, never
    // on a keystroke, so it cannot reach the typing path.
    const [menu, setMenu] = useState<{
      path: string
      x: number
      y: number
      trigger: HTMLElement
    } | null>(null)
    const menuRow = menu === null ? undefined : rows.find((r) => r.path === menu.path)

    // The journal day's context menu (add-reminders): the same floating surface
    // as a page row's, anchored on a calendar day and acting on the open page.
    // Local, like the row menu, so it never touches the typing path.
    const [dayMenu, setDayMenu] = useState<{
      date: string
      x: number
      y: number
      trigger: HTMLElement
    } | null>(null)

    // Open the menu at the invocation point. Chromium fires `contextmenu` for a
    // right-click and for `Shift+F10`/the Menu key; the keyboard invocation
    // reports zero coordinates, so it anchors at the focused row instead.
    const openMenuAt = (trigger: HTMLElement, x: number, y: number, path: string) => {
      setMenu({ path, x, y, trigger })
    }

    const openMenu = (e: ReactMouseEvent<HTMLButtonElement>, path: string) => {
      e.preventDefault()
      const trigger = e.currentTarget
      const rect = trigger.getBoundingClientRect()
      const keyboard = e.clientX === 0 && e.clientY === 0
      openMenuAt(
        trigger,
        keyboard ? rect.left : e.clientX,
        keyboard ? rect.bottom : e.clientY,
        path,
      )
    }

    // Open the day's menu when a page is open to remind about; otherwise the day
    // cell keeps the browser's own menu (no reminder items). Any day opens it
    // (disable-once-for-past-days); the only thing the past takes away is the
    // `Once, on this day` item below.
    const openDayMenuAt = (trigger: HTMLElement, x: number, y: number, date: string) => {
      if (reminderTarget === null) return
      setDayMenu({ date, x, y, trigger })
    }

    const openDayMenu = (e: ReactMouseEvent<HTMLButtonElement>, date: string) => {
      if (reminderTarget === null) return
      e.preventDefault()
      const trigger = e.currentTarget
      const rect = trigger.getBoundingClientRect()
      const keyboard = e.clientX === 0 && e.clientY === 0
      openDayMenuAt(
        trigger,
        keyboard ? rect.left : e.clientX,
        keyboard ? rect.bottom : e.clientY,
        date,
      )
    }

    // The touch context-menu gesture (make-the-app-usable-on-a-phone, design
    // D4): a held press opens the page row's menu, exactly as a right-click
    // does. One set of handlers serves the whole listing; the row carries its
    // path on the element the gesture started on.
    const rowLongPress = useLongPress((point, trigger) => {
      const path = trigger.dataset.path
      if (path !== undefined) openMenuAt(trigger, point.x, point.y, path)
    })

    // A kind badge (merge-sidebar-sections): the page is the default kind and
    // carries none; a board and an asset are marked with a leading letter. The
    // badge is presentational only, so the row stays one button.
    const badge = (kind: 'board' | 'asset') => (
      <span className={styles.badge} aria-hidden="true">
        {kind === 'board' ? 'b' : 'a'}
      </span>
    )

    // A reminder marker (release-reminders): the row says a rule exists for this
    // page, in the kind badge's treatment rather than a second colour (Kami
    // rule, DESIGN.md). Presentational like the badge, so the row's accessible
    // name stays the page's name; the same fact reaches assistive technology
    // through the row menu's removal item, labelled with the schedule.
    const reminderMark = () => (
      <span className={styles.reminderMark} title="Has a reminder" aria-hidden="true">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
      </span>
    )

    // Rows are keyed by vault-relative path. A row's click does what its kind
    // says: a page navigates, a board opens the board editor, an asset opens the
    // file and changes nothing else (ADR-0021).
    const renderRow = (row: SidebarRow, index: number) => {
      const isActive = row.path === activePath
      if (row.kind === 'page') {
        // A page row is a drag source only when its name can be written as a
        // token that reads back to it (drag-references-into-editor, design D3) —
        // the same rule that keeps such a name out of the completion pool.
        const draggable = isReferenceable(row.label)
        return (
          <li
            key={row.path}
            className={styles.item}
            aria-setsize={rows.length}
            aria-posinset={index + 1}
          >
            <button
              type="button"
              className={`${styles.row}${row.pinned ? ` ${styles.rowPinned}` : ''}`}
              data-pinned={row.pinned || undefined}
              data-active={isActive || undefined}
              aria-current={isActive ? 'page' : undefined}
              aria-haspopup="menu"
              data-path={row.path}
              draggable={draggable}
              onDragStart={
                draggable
                  ? (e) => writeDragRef(e.dataTransfer, { kind: 'page', name: row.label })
                  : undefined
              }
              onContextMenu={(e) => openMenu(e, row.path)}
              onClick={() => onSelect(row.path)}
              {...rowLongPress}
            >
              <span className={styles.rowText}>{row.label}</span>
              {reminderRules?.has(row.label.toLowerCase()) ? reminderMark() : null}
            </button>
          </li>
        )
      }
      if (row.kind === 'board') {
        return (
          <li
            key={row.path}
            className={styles.item}
            aria-setsize={rows.length}
            aria-posinset={index + 1}
          >
            <button
              type="button"
              className={styles.row}
              data-active={isActive || undefined}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onOpenBoard?.(row.path)}
            >
              {badge('board')}
              <span className={styles.rowText}>{row.label}</span>
            </button>
          </li>
        )
      }
      // Asset row (vault-assets): labelled by its path inside `assets/`, and a
      // single button that opens the file. It carries no active marking for an
      // ordinary file — the open item is a page or a board — while an open
      // spreadsheet's row is the open item and is marked active like a board's
      // (open-spreadsheets-in-app). It is never dimmed: a row exists only for a
      // file the vault holds. It is also a drag source (drag-references-into-editor).
      return (
        <li
          key={row.path}
          className={styles.item}
          aria-setsize={rows.length}
          aria-posinset={index + 1}
        >
          <button
            type="button"
            className={styles.row}
            data-active={isActive || undefined}
            aria-current={isActive ? 'page' : undefined}
            draggable
            onDragStart={(e) => writeDragRef(e.dataTransfer, { kind: 'asset', path: row.path })}
            onClick={() => onOpenAsset(row.path)}
          >
            {badge('asset')}
            <span className={styles.rowText}>{row.label}</span>
          </button>
        </li>
      )
    }

    // A windowed listing: the rows near the visible part of its body, plus the
    // spacers standing in for the rest, so the body's scroll extent is the whole
    // listing (add-history-navigation, D5).
    const renderListing = (
      listingPieces: ReturnType<typeof windowPieces>,
      row: (index: number) => ReactNode,
    ) =>
      listingPieces.map((piece, i) =>
        piece.kind === 'gap' ? (
          <li
            key={`gap-${i}`}
            className={styles.gap}
            role="presentation"
            aria-hidden="true"
            style={{ height: piece.rows * rowStride }}
          />
        ) : (
          piece.indexes.map(row)
        ),
      )

    // Placeholder rows (indexing-loading-state): decorative, never read as
    // content; sized to the real rows they replace (6px 8px padding + 14px
    // text) so a section doesn't jump when its listing lands.
    const skeletonRows = [0, 1, 2].map((i) => (
      <span key={i} className={`skeleton ${styles.skeletonRow}`} />
    ))

    // Journal placeholder (indexing-loading-state): the calendar's shape at
    // its real geometry — month/year bar, weekday row, 6x7 day grid — all
    // decorative, so the section stays the same size when the calendar renders.
    const journalSkeleton = (
      <div className={styles.calSkeleton} aria-hidden="true">
        <span className={`skeleton ${styles.calMonthBar}`} />
        <div className={styles.calWeekdays}>
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
            <span key={i}>{d}</span>
          ))}
        </div>
        <div className={styles.calGrid}>
          {Array.from({ length: 42 }, (_, i) => (
            <span key={i} className={`skeleton ${styles.calDay}`} />
          ))}
        </div>
      </div>
    )

    // Reveal the open item's row (the status-bar reveal requirement): open the
    // Files section when it is closed, bring the row into view, and put keyboard
    // focus on it. The row is already rendered and marked — `windowPieces` keeps
    // the active index — so this reads the DOM the listing already produces and
    // never re-windows, re-measures, or touches the vault. A view operation that
    // changes nothing else, and a no-op when there is no listing or no row.
    const revealActive = useCallback(() => {
      const list = listRef.current
      const row = list?.querySelector<HTMLElement>('[data-active]')
      if (!list || !row) return
      const section = list.closest('details')
      if (section && !section.open) section.open = true
      // jsdom has no scrollIntoView; the browser does, and focus works in both.
      row.scrollIntoView?.({ block: 'nearest' })
      row.focus()
    }, [])

    // Show and focus the open day in the calendar (focus-the-journal-day-in-the-
    // calendar). A closed `<details>` renders nothing focusable, and a child's
    // effect runs before its parent's, so the section is opened here and the
    // request is handed to the calendar on the next render, once it can take
    // focus. The calendar owns the shown month and the cell; this only opens the
    // way.
    const locateDay = useCallback((date: string) => {
      const section = journalRef.current
      if (section && !section.open) section.open = true
      setLocate((prev) => ({ date, tick: (prev?.tick ?? 0) + 1 }))
    }, [])

    useImperativeHandle(ref, () => ({ revealActive, locateDay }), [revealActive, locateDay])

    // The menu's row page rule, if it has one (remove-reminder-from-the-page-row):
    // the removal item is offered only then. The rule also names the schedule the
    // item deletes, in the words the replacement dialog uses
    // (name-the-schedule-in-remove-reminder).
    const menuRowRule =
      menuRow !== undefined && menuRow.kind === 'page'
        ? reminderRules?.get(menuRow.label.toLowerCase())
        : undefined

    // The session navigation (put-nav-controls-on-the-journal-header): Back,
    // Forward, and Today ride the Journal section's summary row, at its
    // trailing edge. They are the section's own controls rather than a band of
    // the sidebar, so they stay in reach whether the calendar is open or
    // collapsed, and the panel's first row is the section that answers "which
    // day is it". Built once per render: three buttons, off the typing path.
    const navigation = (
      <span className={styles.navRow}>
        <button
          type="button"
          className={styles.navControl}
          aria-label="Back"
          disabled={!canBack}
          onClick={onBack}
        >
          <ChevronIcon direction="back" />
        </button>
        <button
          type="button"
          className={styles.navControl}
          aria-label="Forward"
          disabled={!canForward}
          onClick={onForward}
        >
          <ChevronIcon direction="forward" />
        </button>
        <button
          type="button"
          className={`${styles.navControl} ${styles.navControlLabel}`}
          disabled={!canToday}
          onClick={onToday}
        >
          Today
        </button>
      </span>
    )

    return (
      <aside
        id="sidebar-pane"
        className={collapsed ? `${styles.sidebar} ${styles.collapsed}` : styles.sidebar}
        aria-label="Notes"
        ref={asideRef}
      >
        {/* The Journal section holds the calendar (journal-calendar D1) and
          carries the session navigation on its summary row
          (put-nav-controls-on-the-journal-header). */}
        <Accordion
          title="Journal"
          defaultOpen
          className={styles.sectionFixed}
          actions={navigation}
          ref={journalRef}
        >
          {/* The journal calendar owns the section (journal-calendar D1); it
            stays hidden until a vault is open (no-inert-grid rule). */}
          {loading
            ? journalSkeleton
            : hasVault && (
                <JournalCalendar
                  journalEntries={journalEntries}
                  activePath={activePath}
                  onSelect={onSelect}
                  onDayContextMenu={openDayMenu}
                  onDayLongPress={(date, point, trigger) =>
                    openDayMenuAt(trigger, point.x, point.y, date)
                  }
                  today={today}
                  todayTick={todayTick}
                  locate={locate}
                />
              )}
        </Accordion>
        {/* The Files section (merge-sidebar-sections) owns the single listing:
          pages lead (pinned, then recency), boards and assets trail by path.
          It is open by default and takes the sidebar's remaining height. */}
        <Accordion
          title="Files"
          defaultOpen
          className={styles.section}
          bodyClassName={styles.fillBody}
        >
          <div className={styles.scrollBody} ref={bodyRef} onScroll={onScroll}>
            {loading ? (
              <div className={styles.list} aria-hidden="true">
                {skeletonRows}
              </div>
            ) : rows.length === 0 ? (
              hasVault ? (
                <p className="section-placeholder">No notes yet.</p>
              ) : null
            ) : (
              <ul className={styles.list} ref={listRef}>
                {renderListing(pieces, (index) => renderRow(rows[index], index))}
              </ul>
            )}
          </div>
        </Accordion>
        {/* The page-row context menu: fixed-positioned at the invocation point,
          so where it sits in this tree does not matter. Only page rows open
          it; board and asset rows carry no handler. */}
        {menu !== null ? (
          <RowContextMenu
            x={menu.x}
            y={menu.y}
            restoreFocusTo={menu.trigger}
            onClose={() => setMenu(null)}
            items={[
              {
                label: menuRow?.pinned ? 'Unfavorite' : 'Favorite',
                onSelect: () => onFavorite?.(menu.path),
              },
              ...(menuRowRule !== undefined
                ? [
                    {
                      label: 'Remove reminder',
                      description: describeSchedule(menuRowRule),
                      onSelect: () => onRemoveReminderFor?.(menu.path),
                    },
                  ]
                : []),
              { label: 'Present', onSelect: () => onPresent?.(menu.path) },
            ]}
          />
        ) : null}
        {/* The journal day's context menu (add-reminders): the reminder items
          act on the open page, anchored on the clicked day, and only choose a
          recurrence - it is not where a reminder is removed
          (confirm-replacing-a-reminder). A once reminder is a dead one-off
          before today, so that item alone is shown but unavailable there
          (disable-once-for-past-days); the recurrences match from their anchor
          onward, so they stay available on any day. `YYYY-MM-DD` is zero-padded,
          so a string comparison orders the days. */}
        {dayMenu !== null ? (
          <RowContextMenu
            x={dayMenu.x}
            y={dayMenu.y}
            restoreFocusTo={dayMenu.trigger}
            onClose={() => setDayMenu(null)}
            heading="Reminder"
            items={RECURRENCES.map((recurrence) => ({
              label: RECURRENCE_LABELS[recurrence],
              onSelect: () => onRemind?.(dayMenu.date, recurrence),
              disabled: recurrence === 'once' && dayMenu.date < today,
            }))}
          />
        ) : null}
      </aside>
    )
  }),
)
