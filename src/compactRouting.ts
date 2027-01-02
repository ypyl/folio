import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import type { CompactView } from './compact'

// The compact shell's view routing (add-compact-mobile-shell, design D3/D6):
// which of the three views is shown, how a shown view is chosen, and how the
// device's Back button and Back gesture close a view instead of leaving the
// app. Extracted from App so the composition reads the shell and the phone's
// state machine stays here.
//
// The choice is stored with the item it was made for (`itemKey`, App's
// [activePath, mode]); the landing rule below re-derives the view when the
// item changes. Session-only, like the fold state beside it, so a reload
// re-derives it and nothing is written anywhere.

/** The shown view, or the item it was chosen for. */
export type ChosenView = { view: CompactView; item: string } | null

/** The landing rule (design D6, make-the-app-usable-on-a-phone): the landing
 *  view follows what is open. With no active folder the brand screen leads —
 *  it is where the folder action, the demo, and the browser requirement live —
 *  so a first run on a phone does not open on an empty sidebar. A folder with
 *  nothing open leads with the navigation view, where its listing is; an open
 *  item leads with the editor. While a vault is restoring a page is about to
 *  open, so the editor leads and the brand screen does not flash. */
export function landingView(restoring: boolean, hasItem: boolean, noFolder: boolean): CompactView {
  return restoring || hasItem || noFolder ? 'editor' : 'nav'
}

export function useCompactRouting({
  compact,
  restoring,
  hasItem,
  noFolder,
  itemKey,
  focusEditor,
}: {
  /** The compact breakpoint is active (useCompact): the routing only applies
   *  there, and the focus rule never runs wide. */
  compact: boolean
  /** The app is reopening its stored folder: the editor leads (design D6). */
  restoring: boolean
  /** The main pane hosts a page, a board, or the results view. */
  hasItem: boolean
  /** No folder is active: the brand screen leads. */
  noFolder: boolean
  /** The open item the view would be chosen for; a choice made for another
   *  item does not apply. */
  itemKey: string
  /** Restore focus to the editor (design D1): a covered editor leaves the tab
   *  order, so returning to it hands focus back. */
  focusEditor: () => void
}): {
  /** The view the compact shell shows. */
  compactView: CompactView
  /** The raw choice, for the routes that dismiss it: opening anything (a
   *  row, a board) and a folder switch drop the chosen view, so the landing
   *  rule decides again. */
  setChosenView: Dispatch<SetStateAction<ChosenView>>
  /** Show a view now (reveal/locate flows): pushes the history entry that
   *  makes the device's Back close it (design D3). An entry is pushed only
   *  when a view is opened, so repeated calls cannot stack them. */
  showCompactView: (view: CompactView) => void
  /** Selecting a destination (give-the-phone-a-navigation-bar, design D3):
   *  the shown one does nothing, the editor is the base, and leaving the
   *  editor pushes one entry. Switching between the two non-editor views
   *  pushes nothing, so Back returns to the editor in one step. */
  selectCompactView: (view: CompactView) => void
} {
  const [chosenView, setChosenView] = useState<ChosenView>(null)
  const compactView =
    chosenView?.item === itemKey ? chosenView.view : landingView(restoring, hasItem, noFolder)

  const showCompactView = useCallback(
    (view: CompactView) => {
      setChosenView({ view, item: itemKey })
      if (view !== 'editor') history.pushState({ folioView: view }, '')
    },
    [itemKey],
  )

  const selectCompactView = useCallback(
    (view: CompactView) => {
      if (view === compactView) return
      if (view === 'editor') {
        if (chosenView?.item === itemKey && chosenView.view !== 'editor') {
          // Show the editor now and pop the entry it was opened with; the
          // popstate handler lands on the same view.
          setChosenView({ view: 'editor', item: itemKey })
          history.back()
          return
        }
        setChosenView(null)
        return
      }
      setChosenView({ view, item: itemKey })
      if (compactView === 'editor') history.pushState({ folioView: view }, '')
    },
    [compactView, chosenView, itemKey],
  )

  // Back closes the view. The listener never pushes, so the first Back with the
  // editor shown is still the browser's to handle (design D3).
  useEffect(() => {
    const onPopState = () => setChosenView(null)
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  // Focus follows the view (design D1): a covered editor leaves the tab order,
  // so the platform drops focus on the body when the row that held it is
  // hidden. Returning to the editor restores it. Wide viewports never take
  // this path, so the desktop focus behavior is unchanged.
  const previousView = useRef(compactView)
  useEffect(() => {
    if (compact && previousView.current !== 'editor' && compactView === 'editor') {
      focusEditor()
    }
    previousView.current = compactView
  }, [compact, compactView, focusEditor])

  return { compactView, setChosenView, showCompactView, selectCompactView }
}
