import { expect, test, type Page } from '@playwright/test'
import {
  editor,
  filesSection,
  installVaultPicker,
  listVaultFiles,
  openVault,
  seedVault,
  todayJournalPath,
} from './helpers/vault'

// openspec/specs/history: the session trail. Back, Forward, and Today ride the
// Journal row's trailing edge; the trail is written nowhere, and stepping is
// not a navigation.

const FILES = {
  'pages/Alpha.md': 'Alpha body.',
  'pages/Beta.md': 'Beta body.',
  'pages/Gamma.md': 'Gamma body.',
  'boards/Plan.excalidraw': '{}',
  [todayJournalPath()]: 'Today.',
}

const back = (page: Page) =>
  page.locator('#sidebar-pane').getByRole('button', { name: 'Back', exact: true })
const forward = (page: Page) =>
  page.locator('#sidebar-pane').getByRole('button', { name: 'Forward', exact: true })
const today = (page: Page) =>
  page.locator('#sidebar-pane').getByRole('button', { name: 'Today', exact: true })
const openPage = (page: Page, name: string) =>
  filesSection(page).getByRole('button', { name, exact: true }).click()

test('Back and Forward walk the pages and the board the session opened', async ({ page }) => {
  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, FILES)
  await openVault(page)
  await expect(editor(page)).toContainText('Today.')

  // With only the app's own journal open there is nowhere back to go.
  await expect(back(page)).toBeDisabled()
  await expect(forward(page)).toBeDisabled()
  await expect(today(page)).toBeEnabled()

  await openPage(page, 'Alpha')
  await expect(editor(page)).toContainText('Alpha body.')
  await openPage(page, 'Beta')
  await expect(editor(page)).toContainText('Beta body.')
  await openPage(page, 'Plan.excalidraw')
  await expect(page.locator('.excalidraw canvas.interactive')).toBeVisible({ timeout: 20_000 })

  // Back returns through the pages, and a board's own entry goes back to the
  // page the board was opened from.
  await back(page).click()
  await expect(editor(page)).toContainText('Beta body.')
  await back(page).click()
  await expect(editor(page)).toContainText('Alpha body.')
  await expect(back(page)).toBeEnabled()
  await back(page).click()
  await expect(editor(page)).toContainText('Today.')

  // At the start there is nowhere further back, and Forward retraces the walk.
  await expect(back(page)).toBeDisabled()
  await expect(forward(page)).toBeEnabled()
  await forward(page).click()
  await expect(editor(page)).toContainText('Alpha body.')
  await forward(page).click()
  await expect(editor(page)).toContainText('Beta body.')
})

test('a new navigation from the middle discards what was ahead', async ({ page }) => {
  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, FILES)
  await openVault(page)
  await expect(editor(page)).toContainText('Today.')

  await openPage(page, 'Alpha')
  await openPage(page, 'Beta')
  await openPage(page, 'Gamma')
  await expect(editor(page)).toContainText('Gamma body.')

  await back(page).click()
  await expect(editor(page)).toContainText('Beta body.')
  await expect(forward(page)).toBeEnabled()

  // Opening a page from the middle starts a fresh line: Gamma is no longer
  // ahead, so Forward has nowhere to go.
  await openPage(page, 'Alpha')
  await expect(editor(page)).toContainText('Alpha body.')
  await expect(forward(page)).toBeDisabled()

  // Opening the entry already open adds nothing to the trail.
  await openPage(page, 'Alpha')
  await expect(editor(page)).toContainText('Alpha body.')
  await back(page).click()
  await expect(editor(page)).toContainText('Beta body.')
})

test('a reload starts an empty trail, and stepping writes nothing', async ({ page }) => {
  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, FILES)
  await openVault(page)
  await expect(editor(page)).toContainText('Today.')

  await openPage(page, 'Alpha')
  await openPage(page, 'Beta')
  await back(page).click()
  await expect(editor(page)).toContainText('Alpha body.')

  const before = (await listVaultFiles(page)).filter((path) => !path.startsWith('.folio/'))

  // Stepping moves the open page and adds no entry: two Backs and two Forwards
  // land back on Beta, not on a deeper trail.
  await back(page).click()
  await expect(editor(page)).toContainText('Today.')
  await forward(page).click()
  await forward(page).click()
  await expect(editor(page)).toContainText('Beta body.')
  await expect(forward(page)).toBeDisabled()

  // The trail lives only for the session.
  await page.reload()
  await expect(editor(page)).toContainText('Today.')
  await expect(back(page)).toBeDisabled()
  await expect(forward(page)).toBeDisabled()

  // Nothing was written anywhere by the walk.
  expect((await listVaultFiles(page)).filter((path) => !path.startsWith('.folio/'))).toEqual(before)
})

test('a step returns to the place you left in the page', async ({ page }) => {
  // A page long enough that the pane really scrolls: the place is only
  // observable when there is somewhere to be.
  const long = Array.from({ length: 200 }, (_, i) => `Paragraph ${i}.`).join('\n\n')
  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, { ...FILES, 'pages/Long.md': long })
  await openVault(page)
  await expect(editor(page)).toContainText('Today.')

  const pane = page.locator('main')
  const offset = () => pane.evaluate((el) => Math.round(el.scrollTop))

  await openPage(page, 'Long')
  await expect(editor(page)).toContainText('Paragraph 0.')
  // The editor draws only the lines in view, so a paragraph well below the top
  // is a second, in-page witness of the scroll position.
  await expect(editor(page)).not.toContainText('Paragraph 40.')
  // Scroll partway down, the way a reader would.
  await pane.evaluate((el) => {
    el.scrollTop = 2000
  })
  await expect.poll(offset).toBe(2000)
  await expect(editor(page)).toContainText('Paragraph 40.')

  // A fresh open is a new visit: it starts at the top.
  await openPage(page, 'Alpha')
  await expect(editor(page)).toContainText('Alpha body.')
  expect(await offset()).toBe(0)

  // Back returns the page and the place it was left at, not just the page.
  await back(page).click()
  await expect(editor(page)).not.toContainText('Alpha body.')
  await expect.poll(offset).toBe(2000)
  await expect(editor(page)).toContainText('Paragraph 40.')

  // Forward returns to the page it left, which was never scrolled: the top.
  await forward(page).click()
  await expect(editor(page)).toContainText('Alpha body.')
  expect(await offset()).toBe(0)
})
