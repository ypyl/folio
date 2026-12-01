import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { StatusBar } from './StatusBar'
import { version } from '../../package.json'
import { recentChanges } from '../changelog'
import styles from './StatusBar.module.css'

// App-level status frame (add-status-bar, ui-shell/page-editing specs): the
// crumb and save-state scenarios moved here from the editor pane, plus the
// indexing label, vault info, and the session navigation. Its controls are the
// navigation controls (move-nav-controls-to-status-bar) and the open item's
// name — a page's reveals its Files row (reveal-open-page-in-files), a journal
// day's locates the day in the calendar
// (focus-the-journal-day-in-the-calendar); the remaining groups are
// display-only. The pin star was removed by add-row-context-menu.

describe('StatusBar', () => {
  describe('path group (file breadcrumb)', () => {
    it('shows the vault-relative path as segments with the extension kept', () => {
      render(<StatusBar pagePath="notes/Deep/2026.md" />)
      const crumb = screen.getByTitle('notes/Deep/2026.md')
      expect(crumb.textContent).toBe('notes/Deep/2026.md')
      // Directories live in the shrinkable wrapper; the file name is the
      // separate last segment with .md kept.
      expect(crumb.querySelector(`.${styles.crumbDirs}`)?.textContent).toBe('notes/Deep')
      expect(crumb.querySelector(`.${styles.crumbLast}`)?.textContent).toBe('2026.md')
    })

    it('shows a single segment for a root-level file', () => {
      render(<StatusBar pagePath="todo.md" />)
      const crumb = screen.getByTitle('todo.md')
      expect(crumb.textContent).toBe('todo.md')
      // A root file has no directories wrapper, just the name segment.
      expect(crumb.querySelector(`.${styles.crumbDirs}`)).toBeNull()
      expect(crumb.querySelector(`.${styles.crumbLast}`)?.textContent).toBe('todo.md')
    })

    it('shows the would-be path of a page with no file yet', () => {
      render(<StatusBar pagePath="journals/2099-01-01.md" />)
      expect(screen.getByTitle('journals/2099-01-01.md').textContent).toBe('journals/2099-01-01.md')
    })

    it('leaves the path group empty without a page', () => {
      const { container } = render(<StatusBar pagePath={null} />)
      const path = container.querySelector(`.${styles.path}`)
      expect(path?.textContent).toBe('')
      expect(path?.getAttribute('title')).toBeNull()
    })

    it('keeps the crumb in the accessible tree with the full path tooltip', () => {
      render(<StatusBar pagePath="a/b.md" />)
      const crumb = screen.getByTitle('a/b.md')
      // Real identity text: no aria-hidden, no widget role.
      expect(crumb.getAttribute('aria-hidden')).toBeNull()
      expect(crumb.getAttribute('role')).toBeNull()
    })
  })

  describe('status group', () => {
    it.each([
      ['dirty', 'Unsaved changes'],
      ['saving', 'Saving…'],
      ['failed', 'Save failed'],
    ] as const)('shows %s save state as %s', (state, label) => {
      render(<StatusBar pagePath="a.md" saveState={state} />)
      expect(screen.getByRole('status').textContent).toBe(label)
    })

    it('shows the new-page copy for a page with no file yet', () => {
      render(<StatusBar pagePath="a.md" saveState="dirty" newPage />)
      expect(screen.getByRole('status').textContent).toBe('New page: created on first save')
    })

    it('shows nothing while the page is clean', () => {
      const { container } = render(<StatusBar pagePath="a.md" saveState="clean" />)
      expect(screen.queryByRole('status')).toBeNull()
      expect(container.querySelector(`.${styles.statusText}`)).toBeNull()
    })

    it('shows the indexing label while the index builds', () => {
      render(<StatusBar pagePath={null} indexing />)
      expect(screen.getByRole('status').textContent).toBe('Indexing notes…')
    })

    it('indexing outranks the save text', () => {
      render(<StatusBar pagePath="a.md" saveState="saving" indexing />)
      expect(screen.getByRole('status').textContent).toBe('Indexing notes…')
    })

    it('names the reopening of the stored folder, ahead of the index build', () => {
      render(<StatusBar pagePath={null} restoring />)
      expect(screen.getByRole('status').textContent).toBe('Opening your notes…')

      render(<StatusBar pagePath={null} restoring indexing />)
      expect(screen.getAllByRole('status').at(-1)?.textContent).toBe('Opening your notes…')
    })

    // The elsewhere-edit signal (warn-a-dirty-page-changed-elsewhere): the
    // conflict label is the one save state that is also a control, and only
    // while App hands the action down with it.
    it('shows the conflict as a control that takes the version on disk', () => {
      const onTakeDisk = vi.fn()
      render(<StatusBar pagePath="a.md" saveState="dirty" conflicted onTakeDisk={onTakeDisk} />)
      const control = screen.getByRole('button', {
        name: 'Edited elsewhere, take the version on disk',
      })
      expect(control.textContent).toBe('Edited elsewhere')
      // The control is a button that announces politely, not a status region: a
      // role would take the button's own role away from the accessibility tree.
      expect(control.getAttribute('aria-live')).toBe('polite')
      fireEvent.click(control)
      expect(onTakeDisk).toHaveBeenCalledOnce()
    })

    it('keeps the conflict label plain text without the action', () => {
      render(<StatusBar pagePath="a.md" saveState="dirty" conflicted />)
      const status = screen.getByRole('status')
      expect(status.textContent).toBe('Edited elsewhere')
      expect(status.tagName).toBe('SPAN')
    })

    it('keeps a failed save ahead of the conflict, and the control off it', () => {
      render(<StatusBar pagePath="a.md" saveState="failed" conflicted onTakeDisk={() => {}} />)
      const status = screen.getByRole('status')
      expect(status.textContent).toBe('Save failed')
      expect(status.tagName).toBe('SPAN')
    })

    // The reload report (reload-the-open-page-from-disk, design D6): a plain
    // status line, outranking the save states because the draft's own state did
    // not change.
    it('reports a failed reload ahead of the save state', () => {
      render(<StatusBar pagePath="a.md" saveState="dirty" reloadFailed />)
      expect(screen.getByRole('status').textContent).toBe('Reload failed')
    })

    it('keeps the folder phases above the reload report', () => {
      render(<StatusBar pagePath="a.md" indexing reloadFailed />)
      expect(screen.getByRole('status').textContent).toBe('Indexing notes…')
    })

    it('keeps a failed reload ahead of the conflict control', () => {
      render(
        <StatusBar
          pagePath="a.md"
          saveState="dirty"
          conflicted
          reloadFailed
          onTakeDisk={() => {}}
        />,
      )
      const status = screen.getByRole('status')
      expect(status.textContent).toBe('Reload failed')
      expect(status.tagName).toBe('SPAN')
    })
  })

  describe('reload control (reload-the-open-page-from-disk)', () => {
    it('carries the control in the path group, named for the file and the read', () => {
      const onReload = vi.fn()
      const { container } = render(<StatusBar pagePath="notes/Deep/2026.md" onReload={onReload} />)
      const control = screen.getByRole('button', { name: 'Reload 2026.md from disk' })
      // The press sits on the file it reads: the crumb's own group, after the
      // name segment.
      expect(control.parentElement).toBe(container.querySelector(`.${styles.path}`))
      expect(control.textContent).toBe('⟳')
      fireEvent.click(control)
      expect(onReload).toHaveBeenCalledOnce()
    })

    it('carries no control without the action', () => {
      render(<StatusBar pagePath="notes/Deep/2026.md" />)
      expect(screen.queryByRole('button', { name: /Reload .* from disk/ })).toBeNull()
    })

    it('carries no control without a path', () => {
      render(<StatusBar pagePath={null} onReload={() => {}} />)
      expect(screen.queryByRole('button', { name: /Reload .* from disk/ })).toBeNull()
    })
  })

  describe('vault group', () => {
    it('shows the vault name and its note count as display-only text', () => {
      const { container } = render(<StatusBar pagePath="a.md" vaultName="notes" noteCount={12} />)
      const status = screen.getByTitle('notes (12 notes)')
      expect(status.textContent).toContain('notes')
      expect(status.textContent).toContain('· 12')
      // Display-only: no folder button, no controls on the vault text.
      expect(status.querySelectorAll('button')).toHaveLength(0)
      expect(container.querySelector(`.${styles.vault}`)?.tagName).toBe('DIV')
    })

    it('leaves the vault group empty without a vault', () => {
      const { container } = render(<StatusBar pagePath="a.md" />)
      expect(container.querySelector(`.${styles.vault}`)?.textContent).toBe('')
    })
  })

  describe('version badge (version-in-status-bar)', () => {
    const badge = () => screen.getByRole('button', { name: `v${version}, show the recent changes` })
    const panel = () => screen.queryByRole('group', { name: 'Recent changes' })

    const open = () => {
      render(<StatusBar pagePath="a.md" />)
      fireEvent.click(badge())
    }

    it('shows the running version beside the vault file count', () => {
      const { container } = render(<StatusBar pagePath="a.md" vaultName="notes" noteCount={12} />)
      const label = screen.getByText(`v${version}`)
      // A control now that it discloses the build's changes
      // (show-recent-changes-from-the-version-badge); the label reads the same.
      expect(label.tagName).toBe('BUTTON')
      // Beside the count: the vault group comes first, the badge at the trailing
      // edge, and the badge is not part of the vault group (which stays empty
      // without a vault).
      const vault = container.querySelector(`.${styles.vault}`)
      expect(vault!.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('renders with no vault open', () => {
      // Build identity renders in every app state, the empty one included.
      render(<StatusBar pagePath={null} />)
      screen.getByText(`v${version}`)
    })

    it('starts as a closed disclosure', () => {
      render(<StatusBar pagePath="a.md" />)
      expect(badge().getAttribute('aria-expanded')).toBe('false')
      expect(panel()).toBeNull()
    })

    it('lists the build’s changes newest first, grouped by version', () => {
      open()
      expect(badge().getAttribute('aria-expanded')).toBe('true')
      const groups = Array.from((panel() as HTMLElement).querySelectorAll(`.${styles.changeGroup}`))
      // Each group names the version that shipped its changes and the day they
      // landed; each change sits under its version, newest group first.
      expect(
        groups.map((group) => group.querySelector(`.${styles.changeVersion}`)?.textContent),
      ).toEqual(recentChanges.map((group) => `v${group.version}${group.date}`))
      const changes = groups.map((group) => group.querySelectorAll(`.${styles.change}`))
      expect(changes.map((items) => Array.from(items).map((item) => item.textContent))).toEqual(
        recentChanges.map((group) => group.texts),
      )
      const dates = groups.map((group) => group.querySelector('time')?.getAttribute('datetime'))
      expect(dates).toEqual(recentChanges.map((group) => group.date))
      expect(dates).toEqual([...dates].sort().reverse())
      expect(groups[0].querySelector('time')?.textContent).toBe(recentChanges[0].date)
      // The panel is read, never operated.
      expect(panel()!.querySelectorAll('button, a, input, select')).toHaveLength(0)
    })

    it.each([
      ['a second activation', () => fireEvent.click(badge())],
      ['a press outside the panel', () => fireEvent.pointerDown(document.body)],
      ['the window losing focus', () => fireEvent.blur(window)],
    ])('closes on %s', (_how, dismiss) => {
      open()
      dismiss()
      expect(badge().getAttribute('aria-expanded')).toBe('false')
      expect(panel()).toBeNull()
    })

    it('closes on Escape without moving focus off the badge', () => {
      open()
      badge().focus()
      fireEvent.keyDown(document, { key: 'Escape' })
      expect(panel()).toBeNull()
      expect(document.activeElement).toBe(badge())
    })

    it('stays open on a press inside the panel', () => {
      open()
      fireEvent.pointerDown(panel() as HTMLElement)
      expect(panel()).not.toBeNull()
    })
  })

  describe('no help control (move-help-to-right-panel)', () => {
    it('holds no help button in any state', () => {
      const { container, rerender } = render(<StatusBar pagePath={null} />)
      expect(container.querySelector('[aria-label="Help"]')).toBeNull()
      rerender(<StatusBar pagePath="a.md" saveState="saving" vaultName="notes" noteCount={1} />)
      expect(container.querySelector('[aria-label="Help"]')).toBeNull()
    })
  })

  describe('page-name reveal (reveal-open-page-in-files)', () => {
    it('renders the page name as a control when the app supplies a reveal handler', () => {
      const onRevealPage = vi.fn()
      render(<StatusBar pagePath="notes/Deep/2026.md" onRevealPage={onRevealPage} />)
      const name = screen.getByRole('button', { name: 'Reveal 2026.md in Files' })
      expect(name.textContent).toBe('2026.md')
      fireEvent.click(name)
      expect(onRevealPage).toHaveBeenCalledTimes(1)
    })

    it('leaves the page name as inert text without a handler', () => {
      render(<StatusBar pagePath="notes/Deep/2026.md" />)
      const name = screen
        .getByTitle('notes/Deep/2026.md')
        .querySelector(`.${styles.crumbLast}`) as HTMLElement
      expect(name.tagName).toBe('SPAN')
      expect(name.textContent).toBe('2026.md')
    })

    it('keeps the directory crumbs and the other groups inert', () => {
      const onRevealPage = vi.fn()
      render(
        <StatusBar
          pagePath="notes/Deep/2026.md"
          saveState="saving"
          vaultName="notes"
          noteCount={3}
          onRevealPage={onRevealPage}
        />,
      )
      // The page name is the crumb's only control: the directory segments, the
      // status text, and the vault name carry no activation path.
      const crumb = screen.getByTitle('notes/Deep/2026.md')
      const buttons = crumb.querySelectorAll('button')
      expect(buttons).toHaveLength(1)
      expect(buttons[0].textContent).toBe('2026.md')
      fireEvent.click(crumb.querySelector(`.${styles.crumbDirs}`) as HTMLElement)
      expect(onRevealPage).not.toHaveBeenCalled()
    })
  })

  describe('journal-day locate (focus-the-journal-day-in-the-calendar)', () => {
    it('names a journal day with the file name it prints and the action', () => {
      const onLocateDay = vi.fn()
      render(<StatusBar pagePath="journals/2026-10-21.md" onLocateDay={onLocateDay} />)
      // The name carries the text on the crumb, so what is written on it is what
      // is said to activate it (name-the-crumb-with-what-it-shows).
      const day = screen.getByRole('button', {
        name: 'Show 2026-10-21.md in the Journal calendar',
      })
      expect(day.textContent).toBe('2026-10-21.md')
      expect(day.getAttribute('aria-label')).toContain(day.textContent!)
      fireEvent.click(day)
      expect(onLocateDay).toHaveBeenCalledTimes(1)
    })

    it('leaves a journal day as inert text without the locate handler', () => {
      const { container } = render(<StatusBar pagePath="journals/2026-10-21.md" />)
      const day = container.querySelector(`.${styles.crumbLast}`) as HTMLElement
      expect(day.tagName).toBe('SPAN')
      expect(day.textContent).toBe('2026-10-21.md')
    })

    it("leaves a board's and an asset's name inert", () => {
      const board = render(<StatusBar pagePath="boards/Plan.excalidraw" />)
      expect(within(board.container).queryByRole('button', { name: /Reveal|Show/ })).toBeNull()
      board.unmount()
      const asset = render(<StatusBar pagePath="assets/chart.png" />)
      expect(within(asset.container).queryByRole('button', { name: /Reveal|Show/ })).toBeNull()
    })
  })

  describe('the bar performs no actions', () => {
    it('leaves its metadata groups inert', () => {
      const { container } = render(
        <StatusBar pagePath="notes/a.md" saveState="saving" vaultName="notes" noteCount={3} />,
      )
      // The directories, the status text, and the vault statistics are text:
      // the bar's controls are the page name's crumb and the version badge,
      // each asserted where it lives.
      for (const group of [styles.crumbDirs, styles.center, styles.vault]) {
        expect(container.querySelector(`.${group}`)!.querySelectorAll('button, a')).toHaveLength(0)
      }
    })
  })

  describe('navigation controls (move-nav-controls-to-the-sidebar)', () => {
    it('holds no Back, Forward, or Today control, in any state', () => {
      const { container, rerender } = render(
        <StatusBar pagePath="a.md" saveState="saving" vaultName="notes" noteCount={3} />,
      )
      // The three session controls live in the sidebar's navigation row; the
      // bar keeps the crumb, the status text, and the folder statistics.
      for (const name of ['Back', 'Forward', 'Today']) {
        expect(container.querySelector(`[aria-label="${name}"]`)).toBeNull()
      }
      rerender(<StatusBar pagePath="journals/2026-09-15.md" saveState="dirty" />)
      for (const name of ['Back', 'Forward', 'Today']) {
        expect(container.querySelector(`[aria-label="${name}"]`)).toBeNull()
      }
    })
  })
})

describe('agent activity disclosure (add-agent-activity-log)', () => {
  const entries = [
    {
      at: Date.UTC(2026, 10, 14, 13, 2),
      tool: 'edit_note',
      path: 'pages/Inbox.md',
      added: 2,
      removed: 1,
    },
    {
      at: Date.UTC(2026, 10, 14, 12, 40),
      tool: 'add_reminder',
      path: '.folio/reminders.md',
      added: 1,
      removed: 0,
    },
  ]

  const control = () => screen.getByRole('button', { name: /^agent: / })

  it('renders no control while the app supplies no record', () => {
    render(<StatusBar pagePath="a.md" />)
    expect(screen.queryByRole('button', { name: /^agent: / })).toBeNull()
  })

  it('reports the count and opens the record', () => {
    render(<StatusBar pagePath="a.md" activity={entries} onOpenActivityPath={vi.fn()} />)
    expect(control().textContent).toBe('agent: 2')
    expect(control().getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(control())
    expect(control().getAttribute('aria-expanded')).toBe('true')
    const panel = screen.getByRole('group', { name: 'Agent activity' })
    const rows = Array.from(panel.querySelectorAll('li'))
    // Newest first, each naming the action, the path, and the time.
    expect(rows[0].textContent).toContain('edit_note')
    expect(rows[0].textContent).toContain('pages/Inbox.md')
    expect(rows[0].querySelector('time')?.textContent).toMatch(/^\d{2}:\d{2}$/)
    expect(rows[1].textContent).toContain('add_reminder')
  })

  it('opens the page a row names and offers nothing else', () => {
    const onOpen = vi.fn()
    render(<StatusBar pagePath="a.md" activity={entries} onOpenActivityPath={onOpen} />)
    fireEvent.click(control())
    const panel = screen.getByRole('group', { name: 'Agent activity' })
    const row = within(panel).getByRole('button', { name: /edit_note/ })
    fireEvent.click(row)
    expect(onOpen).toHaveBeenCalledWith('pages/Inbox.md')
    // Review only (ADR-0036): no revert, no dismiss, no diff control.
    expect(within(panel).getAllByRole('button')).toHaveLength(entries.length)
  })

  it.each([
    ['a second activation', () => fireEvent.click(control())],
    ['a press outside the panel', () => fireEvent.pointerDown(document.body)],
    ['the window losing focus', () => fireEvent.blur(window)],
  ])('closes on %s', (_how, dismiss) => {
    render(<StatusBar pagePath="a.md" activity={entries} onOpenActivityPath={vi.fn()} />)
    fireEvent.click(control())
    expect(screen.getByRole('group', { name: 'Agent activity' })).toBeTruthy()
    dismiss()
    expect(screen.queryByRole('group', { name: 'Agent activity' })).toBeNull()
  })

  it('closes on Escape', () => {
    render(<StatusBar pagePath="a.md" activity={entries} onOpenActivityPath={vi.fn()} />)
    fireEvent.click(control())
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('group', { name: 'Agent activity' })).toBeNull()
  })

  it('says so when the session recorded nothing', () => {
    render(<StatusBar pagePath="a.md" activity={[]} onOpenActivityPath={vi.fn()} />)
    expect(control().textContent).toBe('agent: 0')
    fireEvent.click(control())
    screen.getByText('No agent actions this session.')
  })

  it('opening and closing writes nothing', () => {
    const onOpen = vi.fn()
    render(<StatusBar pagePath="a.md" activity={entries} onOpenActivityPath={onOpen} />)
    fireEvent.click(control())
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onOpen).not.toHaveBeenCalled()
    expect(localStorage.length).toBe(0)
  })
})
