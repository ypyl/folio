import { useCallback, useEffect, useRef, useState } from 'react'
import { DraftStore } from './editor/drafts'
import { createDebouncedSaver } from './editor/saver'
import type { SessionTrace } from './trace/session'
import type { VaultStorage } from './vault/storage'

// The app's two debounced writers (design C1/C2, add-whiteboards D7): the page
// writer over the draft store, the board writer over the open board's scene,
// and the flush that carries their pending writes out when the tab goes away.
// Extracted from App so the composition reads what is written and this file
// owns when: the debounce, the folder-scoped rebuild, and the last-chance
// flush. The writes themselves go through useIndex's write-through paths, so
// nothing here touches the index or the folder directly.

/** How long after the last edit a scheduled write lands. */
const SAVE_DELAY_MS = 1000

export function useWriters({
  drafts,
  storage,
  savePage,
  saveBoard,
  session,
  bumpDraftVersion,
}: {
  /** Per-page edit state (design C1): the page writer's compare-skip reads it. */
  drafts: DraftStore
  /** The active folder's storage: both writers are rebuilt per folder, and the
   *  previous one's cleanup flushes its pending write first, so clearing the
   *  drafts alongside loses nothing. */
  storage: VaultStorage | undefined
  savePage: (path: string, content: string) => Promise<boolean>
  saveBoard: (path: string, scene: string) => Promise<boolean>
  /** The session trace, for the flush the pagehide triggers (design D8). */
  session: SessionTrace | null | undefined
  /** Bump the draft render version, so the save indicator follows the write. */
  bumpDraftVersion: () => void
}): {
  /** Schedule a page's text for its debounced write. Nothing when no writer
   *  is live (no folder), exactly what the inline call did. */
  schedulePage: (path: string, content: string) => void
  /** Forget a page's scheduled write (reload-the-open-page-from-disk, design
   *  D4): the text the file now holds replaced it, so writing it would put the
   *  discarded edits back. */
  cancelPage: (path: string) => void
  /** Schedule a board's scene for its debounced write, and mark the board
   *  saving. Panning never reaches here (the board view filters camera-only
   *  changes), so this runs once per real edit. */
  scheduleBoard: (path: string, scene: string) => void
  /** The open board's save state, as the status bar reads it. */
  boardSaveState: 'clean' | 'saving' | 'failed'
  /** Baseline the board save state: opening a board starts it clean, whatever
   *  the previous board's last write did. */
  boardOpened: () => void
} {
  const saverRef = useRef<ReturnType<typeof createDebouncedSaver> | null>(null)
  const boardSaverRef = useRef<ReturnType<typeof createDebouncedSaver> | null>(null)
  const [boardSaveState, setBoardSaveState] = useState<'clean' | 'saving' | 'failed'>('clean')

  const schedulePage = useCallback((path: string, content: string) => {
    saverRef.current?.schedule(path, content)
  }, [])

  const cancelPage = useCallback((path: string) => {
    saverRef.current?.cancel(path)
  }, [])

  const scheduleBoard = useCallback((path: string, scene: string) => {
    setBoardSaveState('saving')
    boardSaverRef.current?.schedule(path, scene)
  }, [])

  const boardOpened = useCallback(() => setBoardSaveState('clean'), [])

  // Clear drafts and rebuild the saver whenever the active storage changes
  // (drafts are disposable like the index, ADR-0004). The previous saver's
  // cleanup flushes its pending write first, so clearing here loses nothing.
  // savePage is a stable identity from useIndex, so this effect runs once per
  // folder.
  useEffect(() => {
    drafts.clear()
    const saver = createDebouncedSaver(async (path, content) => {
      // Compare-skip (design C2): if the draft went back to the saved text
      // before the timer fired (an undo), there is nothing to write. A draft
      // that is already gone (a folder switch cleared the store while this
      // flush was running) is still written: the text was typed.
      const draft = drafts.get(path)
      if (draft && draft.content === draft.saved) return true
      drafts.beginSave(path)
      bumpDraftVersion()
      const ok = await savePage(path, content)
      // The written text, not the draft's: an edit that arrived during the write
      // must stay dirty so the next flush carries it (design C2).
      if (ok) drafts.succeed(path, content)
      else drafts.fail(path)
      bumpDraftVersion()
      return ok
    }, SAVE_DELAY_MS)
    saverRef.current = saver
    return () => {
      saver.dispose()
      saverRef.current = null
    }
  }, [storage, drafts, savePage, bumpDraftVersion])

  // Board writer (add-whiteboards, design D7): the same debounced-saver shape
  // as the page writer, over the active folder's storage. Rebuilt per folder,
  // disposed on unmount.
  useEffect(() => {
    boardSaverRef.current?.dispose()
    const saver = createDebouncedSaver(async (path, scene) => {
      const ok = await saveBoard(path, scene)
      setBoardSaveState(ok ? 'clean' : 'failed')
      return ok
    }, SAVE_DELAY_MS)
    boardSaverRef.current = saver
    return () => {
      saver.dispose()
      boardSaverRef.current = null
    }
  }, [storage, saveBoard])

  // The debounce leaves a short window in which the last edits are only in
  // memory. A hidden tab or a page going away flushes both writers, so closing
  // or reloading the tab does not drop them. The writes are async and
  // best-effort; the listener lives for the app's whole life. The byte-budget
  // version of the same fact (add-session-trace-logs): the flush is recorded
  // with what it carried, and the session's buffered trace lines go out too, so
  // a reload or a close leaves the log as current as the notes.
  useEffect(() => {
    const flush = (trigger: string) => {
      const writes = (saverRef.current?.pending() ?? 0) + (boardSaverRef.current?.pending() ?? 0)
      session?.event('info', 'flush', { trigger, writes })
      void saverRef.current?.flush()
      void boardSaverRef.current?.flush()
      void session?.flush()
    }
    const onPageHide = () => flush('pagehide')
    const onHidden = () => {
      if (document.visibilityState === 'hidden') flush('hidden')
    }
    window.addEventListener('pagehide', onPageHide)
    document.addEventListener('visibilitychange', onHidden)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
      document.removeEventListener('visibilitychange', onHidden)
    }
  }, [session])

  return { schedulePage, cancelPage, scheduleBoard, boardSaveState, boardOpened }
}
