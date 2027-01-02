import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ConfirmReload } from './ConfirmReload'

// reload-the-open-page-from-disk: a reload replaces the open page's text with
// the file's, so a page with unsaved edits asks first. The dialog names the page
// and the loss, starts focus on Cancel, and reports Reload and Cancel as
// distinct single outcomes.

// jsdom 30 has no <dialog> modal API (the app test's precedent): stub the two
// methods so the component's real open path runs and role queries can see it.
beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    writable: true,
    value(this: HTMLDialogElement) {
      this.setAttribute('open', '')
    },
  })
})

const open = (onConfirm = vi.fn(), onCancel = vi.fn()) =>
  render(<ConfirmReload page="2026-10-06.md" onConfirm={onConfirm} onCancel={onCancel} />)

describe('ConfirmReload', () => {
  it('names the page and the unsaved edits the reload discards', () => {
    open()
    const dialog = screen.getByRole('dialog', { name: 'Reload from disk?' })
    expect(dialog.getAttribute('open')).not.toBeNull()
    expect(dialog.textContent).toContain('2026-10-06.md')
    expect(dialog.textContent).toContain('unsaved edits')
    expect(dialog.textContent).toContain('discards them')
  })

  it('starts focus on Cancel so Enter cannot discard edits by accident', () => {
    open()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }))
  })

  it('reports Reload once and does not cancel', () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    open(onConfirm, onCancel)
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('reports Escape and the Cancel control as the same cancellation', () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    open(onConfirm, onCancel)

    fireEvent(screen.getByRole('dialog', { name: 'Reload from disk?' }), new Event('cancel'))
    expect(onCancel).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledTimes(2)
    expect(onConfirm).not.toHaveBeenCalled()
  })
})
