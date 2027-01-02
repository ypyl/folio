import { Fragment, useEffect, useId, useRef, useState } from 'react'
import { version } from '../../package.json'
import { recentChanges } from '../changelog'
import type { DraftStatus } from '../editor/drafts'
import { saveStateLabel, EDITED_ELSEWHERE } from './saveLabel'
import styles from './StatusBar.module.css'

// App-level status frame (add-status-bar, ui-shell spec): one always-present
// thin bar below the workspace showing the open page's file path, the
// save/indexing status, and the active vault's name and note count (right). The
// bar sits outside all pane scroll regions, so its content never scrolls. Groups
// empty when their content has no source. The path group's controls are the
// open item's name, the reload control (reload-the-open-page-from-disk), and the
// copy-path control (copy-page-path). A page's name reveals its row in the Files
// listing (reveal-open-page-in-files) and a journal day's locates the day in the
// Journal calendar (focus-the-journal-day-in-the-calendar). Either name spells
// the file name the crumb prints, so what is written on it is what a person says
// to activate it (name-the-crumb-with-what-it-shows), while the directory crumbs
// and the other groups stay display-only. The question-mark help button and its
// modal lived here until move-help-to-right-panel moved the reference into the
// right panel, the pin star lived here until add-row-context-menu moved
// favoriting to a page row's context menu, and Back, Forward, and Today lived
// here until move-nav-controls-to-the-sidebar moved them onto the sidebar's
// JOURNAL row.

// The pin toggle's label stem was here; favoriting moved to the row's context
// menu (add-row-context-menu), so the bar no longer names a page for it.

// The disclosure behaviour the bar's trailing control uses
// (show-recent-changes-from-the-version-badge): open on
// activation, and close on every ordinary way out, a second activation, a press
// outside, Escape, or the window losing focus. Focus stays on the control, so
// reading either panel never takes the user's place in the document.
function useDisclosure() {
  const [open, setOpen] = useState(false)
  const group = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    const onPointerDown = (event: Event) => {
      if (!group.current?.contains(event.target as Node)) close()
    }
    // Escape is read on the document so it works wherever focus went, and in
    // the capture phase because the editor may stop it from bubbling. It does
    // not stop the key itself: a surface that also claims Escape still gets it.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('blur', close)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('blur', close)
    }
  }, [open])

  return { open, setOpen, group }
}

// The running version (version-in-status-bar), now a disclosure
// (show-recent-changes-from-the-version-badge): the bar's trailing edge names
// the build, and activating it lists what that build carries. The entries come
// from the bundled changelog, parsed once at module load, so opening the panel
// costs one render and nothing else. A build whose changelog parsed to nothing
// keeps the plain label: the bar never offers a control that opens an empty
// panel.
function VersionBadge() {
  const { open, setOpen, group } = useDisclosure()
  const headingId = useId()
  const panelId = useId()

  const label = `v${version}`
  if (recentChanges.length === 0) return <span className={styles.version}>{label}</span>

  return (
    <div className={styles.versionGroup} ref={group}>
      <button
        type="button"
        className={styles.version}
        aria-label={`${label}, show the recent changes`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((shown) => !shown)}
      >
        {label}
      </button>
      {open && (
        // A named group rather than a bare box: the heading names the panel in
        // the accessibility tree, and a test can ask for it by that name.
        <div className={styles.changes} id={panelId} role="group" aria-labelledby={headingId}>
          <p className={styles.changesHeading} id={headingId}>
            Recent changes
          </p>
          <ul className={styles.changesList}>
            {recentChanges.map((group) => (
              <li key={`${group.version} ${group.date}`} className={styles.changeGroup}>
                <p className={styles.changeVersion}>
                  <span>v{group.version}</span>
                  <time className={styles.changeDate} dateTime={group.date}>
                    {group.date}
                  </time>
                </p>
                <ul className={styles.changeTexts}>
                  {group.texts.map((text) => (
                    <li key={text} className={styles.change}>
                      <span className={styles.changeText}>{text}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

export function StatusBar({
  pagePath,
  saveState = 'clean',
  newPage = false,
  indexing = false,
  restoring = false,
  conflicted = false,
  onTakeDisk,
  onReload,
  reloadFailed = false,
  vaultName,
  noteCount,
  onRevealPage,
  onLocateDay,
}: {
  /** The open page's vault-relative path, or null when no page is open. */
  pagePath: string | null
  saveState?: DraftStatus
  /** The open page has no file yet; its first save creates it. */
  newPage?: boolean
  /** The active folder's index is building (indexing-loading-state). */
  indexing?: boolean
  /** The app is reopening its stored folder (show-what-is-loading): the phase
   *  before the index builds, named in the same status slot. */
  restoring?: boolean
  /** The open page's unsaved edits started from text the file no longer holds
   *  (warn-a-dirty-page-changed-elsewhere). App supplies it only with the gate
   *  on, so a shipped build never names the conflict. */
  conflicted?: boolean
  /** Take the file's text: the conflict label's action. Absent, or present
   *  without the conflict, keeps the status text plain. */
  onTakeDisk?: () => void
  /** Read the open page's file again (reload-the-open-page-from-disk). App
   *  supplies it only while the open item is a page or journal day the folder
   *  holds, so its absence is what keeps the control off the bar. */
  onReload?: () => void
  /** The latest reload could not read the file (design D6). Also clears the
   *  conflict label's claim on the slot: a reload that failed is the newer,
   *  more actionable fact. */
  reloadFailed?: boolean
  vaultName?: string
  /** How many notes the active folder holds (the index's page count, or the
   *  folder's own count by the same rule while the index builds). */
  noteCount?: number
  /** Reveal the open page's row in the sidebar's Files listing
   *  (reveal-open-page-in-files). App supplies it for a page; a page with no file
   *  yet is created by the reveal so it can have a row
   *  (reveal-a-page-that-has-no-file). A board, an asset, and a journal day keep
   *  inert text, which is what the absence of this prop means. */
  onRevealPage?: () => void
  /** Locate the open journal day in the Journal calendar
   *  (focus-the-journal-day-in-the-calendar): shows the left navigation and the
   *  Journal section, moves the calendar to the day's month, and places focus on
   *  the day's cell. App supplies it for a journal day and omits it otherwise, so
   *  a page's crumb and a day's are never both controls. */
  onLocateDay?: () => void
}) {
  const segments = pagePath?.split('/') ?? []
  const hasDirs = segments.length > 1
  // One copy for this bar and the compact app bar (give-the-phone-a-navigation-
  // bar): indexing outranks the save state, and a page with no file reads as a
  // new page. The elsewhere-edit signal reads here too
  // (warn-a-dirty-page-changed-elsewhere), because this label is the one copy
  // of that fact the shell owns.
  const statusText = saveStateLabel({
    saveState,
    newPage,
    indexing,
    restoring,
    conflicted,
    reloadFailed,
  })
  // The control exists only while the label is the conflict's: a failed save or
  // a folder phase may own the slot, and a press that promises the disk text
  // must not sit on a label that says something else.
  const conflictControl = conflicted && onTakeDisk !== undefined && statusText === EDITED_ELSEWHERE

  return (
    <footer data-tour="status" className={styles.bar}>
      {/* Session navigation lived here until move-nav-controls-to-the-sidebar
          moved Back, Forward, and Today into the sidebar's navigation row, so
          the bar can lead with the open item. The compact footer is the
          navigation bar now; this one renders only above the breakpoint. */}
      <div className={styles.path} title={pagePath ?? undefined}>
        {/* The reload control (reload-the-open-page-from-disk) leads the path
            group so the press sits before the file it reads; the copy control
            trails it. The glyph is decoration and the accessible name says what
            the press does, the way the crumb's own control is named. */}
        {onReload && segments.length > 0 && (
          <button
            type="button"
            className={styles.reload}
            aria-label={`Reload ${segments[segments.length - 1]} from disk`}
            title={`Reload ${segments[segments.length - 1]} from disk`}
            onClick={onReload}
          >
            <span aria-hidden="true">⟳</span>
          </button>
        )}
        {hasDirs && (
          <>
            <span className={styles.crumbDirs}>
              {segments.slice(0, -1).map((segment, i) => (
                <Fragment key={`${i}-${segment}`}>
                  {i > 0 && (
                    <span className={styles.crumbSep} aria-hidden="true">
                      /
                    </span>
                  )}
                  {segment}
                </Fragment>
              ))}
            </span>
            <span className={styles.crumbSep} aria-hidden="true">
              /
            </span>
          </>
        )}
        {segments.length > 0 &&
          (onRevealPage || onLocateDay ? (
            // The open item's name is the bar's one non-navigation control: a
            // page's reveals its row in Files and does nothing else
            // (reveal-open-page-in-files); a journal day's locates the day in
            // the calendar and does nothing else
            // (focus-the-journal-day-in-the-calendar). Either name carries the
            // text the crumb prints, so what is on screen is what is said to
            // activate it (name-the-crumb-with-what-it-shows).
            <button
              type="button"
              className={`${styles.crumbLast} ${styles.crumbReveal}`}
              aria-label={
                onLocateDay
                  ? `Show ${segments[segments.length - 1]} in the Journal calendar`
                  : `Reveal ${segments[segments.length - 1]} in Files`
              }
              onClick={onLocateDay ?? onRevealPage}
            >
              {segments[segments.length - 1]}
            </button>
          ) : (
            <span className={styles.crumbLast}>{segments[segments.length - 1]}</span>
          ))}
        {/* The copy control puts the whole vault-relative path, directories and
            extension included, on the clipboard. It appears whenever the path
            group shows a path and changes nothing in the app or the folder. */}
        {pagePath && segments.length > 0 && (
          <button
            type="button"
            className={styles.copy}
            aria-label={`Copy path ${pagePath}`}
            title={`Copy path ${pagePath}`}
            onClick={() => {
              void navigator.clipboard.writeText(pagePath).catch(() => {})
            }}
          >
            <span aria-hidden="true">⧉</span>
          </button>
        )}
      </div>
      <div className={styles.center}>
        {statusText !== null ? (
          conflictControl && onTakeDisk ? (
            // The elsewhere-edit signal (warn-a-dirty-page-changed-elsewhere):
            // the label is the action. It stays a button - `role="status"` would
            // take the button's own role away - and carries `aria-live`, the
            // polite announcement `status` would have given, so assistive
            // technology hears the conflict as it hears a save. The accessible
            // name says what the press does, the way the crumb's control does
            // (name-the-crumb-with-what-it-shows).
            <button
              type="button"
              className={`${styles.statusText} ${styles.statusControl}`}
              aria-live="polite"
              aria-label={`${EDITED_ELSEWHERE}, take the version on disk`}
              onClick={onTakeDisk}
            >
              {statusText}
            </button>
          ) : (
            <span className={styles.statusText} role="status">
              {statusText}
            </span>
          )
        ) : null}
      </div>
      <div className={styles.vault}>
        {vaultName !== undefined && noteCount !== undefined ? (
          <span className={styles.vaultStatus} title={`${vaultName} (${noteCount} notes)`}>
            <span className={styles.vaultName}>{vaultName}</span>
            <span className={styles.vaultCount}>· {noteCount}</span>
          </span>
        ) : null}
      </div>
      {/* The running build's identity beside the vault's note count. A sibling
          of the vault group rather than a child, so the group stays empty when no
          folder is active. */}
      <VersionBadge />
    </footer>
  )
}
