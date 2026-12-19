import { expect, test } from '@playwright/test'

// openspec/specs/demo: the guided demo is a virtual vault, so it opens even
// where local folders cannot. Every check below runs with the File System
// Access API removed, which is Firefox and Safari's situation.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showDirectoryPicker', {
      configurable: true,
      value: undefined,
    })
  })
})

test('the guided demo opens without a folder picker and demonstrates every feature', async ({
  page,
}) => {
  await page.goto('/')

  // The browser requirement is a warning card, and the demo is the one action
  // it leaves.
  await expect(page.getByText('Chrome, Edge, or Brave required')).toBeVisible()
  await expect(page.getByText(/You can still open the guided demo/)).toBeVisible()
  await page.getByRole('button', { name: 'Open the guided demo' }).click()

  const editor = page.locator('.cm-content')
  await expect(editor).toContainText('Welcome to the Folio demo')
  await expect(editor).toContainText('## Table of contents')
  await expect(page.getByRole('button', { name: 'Open the demo vault' })).toBeVisible()
  await expect(page.getByText('Demo vault')).toBeVisible()
  // Seeded files are the shape the app writes, terminal blank line included:
  // a page whose ending the editor would normalize opens already unsaved.
  await expect(page.locator('footer')).not.toContainText('Unsaved changes')

  // The session-only rule is a visible notice that stays while the page
  // scrolls, not a paragraph a reader can scroll past.
  const notice = page.getByText('Changes last for this session and are never saved to your disk.')
  await expect(notice).toBeVisible()
  const pane = page.locator('[data-tour="editor"]')
  await pane.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await expect(notice).toBeVisible()
  const paneBox = (await pane.boundingBox())!
  const noticeBox = (await notice.boundingBox())!
  expect(noticeBox.y).toBeLessThan(paneBox.y + 60)
  await pane.evaluate((el) => {
    el.scrollTop = 0
  })

  // The guide's table of contents is made of live reference badges.
  await editor.getByText('#References', { exact: true }).first().click()
  await expect(editor).toContainText('A reference is how one page names another')
  // A deliberately missing name is still a working reference.
  await editor.getByText('#missing-topic', { exact: true }).click()
  await expect(page.getByTitle('pages/missing-topic.md')).toBeVisible()

  // Bring the guide back from the blank page and open its chapters through
  // their reference badges, so the demo needs no outside content.
  const files = page.locator('#sidebar-pane')
  await files.getByRole('button', { name: 'Welcome' }).click()
  await expect(editor).toContainText('## Table of contents')
  await editor.getByText('#Assets', { exact: true }).click()
  await expect(editor).toContainText('An image from the vault')
  await expect(page.locator('.folio-image[data-resolved] img')).toBeVisible()

  // Back to the Welcome page, then into the board chapter.
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(editor).toContainText('## Table of contents')
  await editor.getByText('#Boards', { exact: true }).first().click()
  await expect(editor).toContainText('Open the demo board')
  await editor.getByText('#![[How Folio works]]', { exact: true }).click()
  await expect(page.locator('.excalidraw canvas.interactive')).toBeVisible({ timeout: 20_000 })

  // The Presenting chapter becomes a real deck from its row menu: formatted
  // headings, separate slides, and a clean return to the page.
  await files.getByRole('button', { name: 'Welcome' }).click()
  await expect(editor).toContainText('## Table of contents')
  await editor.getByText('#Presenting', { exact: true }).first().click()
  await expect(editor).toContainText('Any page can become a deck')
  // The listing is windowed: bring the row into view and let the window settle
  // before right-clicking, since any scroll dismisses an open row menu.
  const presenting = files.getByRole('button', { name: 'Presenting' })
  await presenting.scrollIntoViewIfNeeded()
  await expect(presenting).toBeInViewport()
  await presenting.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Present' }).click()
  const deck = page.getByRole('dialog', { name: 'Presentation' })
  await expect(deck.locator('h1')).toHaveText('Presenting')
  await expect(deck).toContainText('1 / 3')
  await deck.getByRole('button', { name: 'Next slide' }).click()
  await expect(deck).toContainText('A second slide')
  await deck.getByRole('button', { name: 'Close presentation' }).click()
  await expect(deck).toHaveCount(0)
  await expect(editor).toContainText('Any page can become a deck')

  // The Diagrams chapter draws its own fence: the engine loads lazily, so this
  // waits for the drawing instead of asserting it synchronously.
  await files.getByRole('button', { name: 'Welcome' }).click()
  await expect(editor).toContainText('## Table of contents')
  await editor.getByText('#Diagrams', { exact: true }).first().click()
  await expect(editor).toContainText('A drawing that is just a fence')
  const diagram = page.locator('figure.folio-diagram[data-state="drawn"]')
  await expect(diagram).toBeVisible({ timeout: 20_000 })
  await expect(diagram.locator('svg')).toBeVisible()

  // The Spreadsheets chapter holds a real workbook: its link opens the sheet
  // view in the main pane (the e2e build enables the experimental feature).
  await files.getByRole('button', { name: 'Welcome' }).click()
  await expect(editor).toContainText('## Table of contents')
  await editor.getByText('#Spreadsheets', { exact: true }).first().click()
  await expect(editor).toContainText('A workbook in the vault')
  await editor.getByText('the demo budget').click({ modifiers: ['Control'] })
  const sheet = page.locator('[data-sheet-host]')
  await expect(sheet).toBeVisible({ timeout: 20_000 })
  await expect(sheet).toContainText('Budget')
  await expect(sheet).toContainText('Rent')
  await expect(sheet).toContainText('1200')
  await expect(sheet).toContainText('Plan')

  // Files covers every kind: scroll its own body to the end so the board and
  // asset rows enter the window, then read them.
  await files.getByRole('button', { name: 'Welcome' }).click()
  await expect(editor).toContainText('## Table of contents')
  const fileList = files.getByRole('list').last()
  await fileList.evaluate((el) => {
    const body = el.parentElement as HTMLElement
    body.scrollTop = body.scrollHeight
  })
  await expect(files.getByRole('button', { name: 'How Folio works' })).toBeVisible()
  await expect(files.getByRole('button', { name: 'budget.xlsx' })).toBeVisible()
  await expect(files.getByRole('button', { name: 'folio-flow.svg' })).toBeVisible()

  // Today opens the demo's own day and writes its due reminders into it.
  await page.getByRole('button', { name: 'Today' }).click()
  await expect(editor).toContainText('Water the plants')
  await expect(editor).toContainText('Weekly review')

  // The demo is session-only: a reload does not restore it.
  await page.reload()
  await expect(page.getByText(/You can still open the guided demo/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open the demo vault' })).toHaveCount(0)
})
