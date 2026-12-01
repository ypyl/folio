import { useEffect, useRef } from 'react'
import styles from './ConfirmReload.module.css'

/**
 * The reload confirmation (reload-the-open-page-from-disk, design D4): a reload
 * replaces the open page's text with the file's, so a page with unsaved edits
 * loses them. The native `<dialog>` gives the top layer, focus containment, and
 * Escape (the reminder-replacement precedent); this component adds the copy, the
 * two controls, and the rule that focus starts on `Cancel` so a stray Enter
 * cannot discard edits.
 */
export function ConfirmReload({
  page,
  onCancel,
  onConfirm,
}: {
  /** The open page's file name, as the status bar's crumb prints it. */
  page: string
  onCancel: () => void
  onConfirm: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    // jsdom has no modal API; the browser does, and the copy is what matters in
    // a test (the search spotlight's precedent).
    if (typeof dialog.showModal === 'function' && !dialog.open) dialog.showModal()
    cancelRef.current?.focus()
  }, [])

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-label="Reload from disk?"
      // Escape is a dismissal, not a close with a side effect: report it as the
      // user's cancel and let the owner unmount the dialog.
      onCancel={(e) => {
        e.preventDefault()
        onCancel()
      }}
    >
      <p className={styles.title}>Reload from disk?</p>
      <p className={styles.body}>
        {page} has unsaved edits. Reloading shows the file's text and discards them.
      </p>
      <div className={styles.actions}>
        <button
          ref={cancelRef}
          type="button"
          className={`btn-secondary ${styles.cancel}`}
          onClick={onCancel}
        >
          Cancel
        </button>
        <button type="button" className={styles.reload} onClick={onConfirm}>
          Reload
        </button>
      </div>
    </dialog>
  )
}
