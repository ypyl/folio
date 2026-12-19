import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import {
  editor,
  filesSection,
  installVaultPicker,
  listVaultFiles,
  openVault,
  readVaultFileBase64,
  seedVault,
  todayJournalPath,
} from './helpers/vault'

// openspec/specs/spreadsheets: the workbook opens in the main pane through the
// lazily loaded opencell viewer, writes nothing, and leaves the app's own
// surface untouched. Playwright runs with VITE_SHEETS=1 so the real viewer is
// exercised here; unit tests cover the shipped build's off gate.

const WORKBOOK_BASE64 = readFileSync(resolve('tests/e2e/fixtures/simple.xlsx')).toString('base64')

const bodyStyle = (page: Page) =>
  page.evaluate(() => {
    const style = getComputedStyle(document.body)
    return {
      fontFamily: style.fontFamily,
      fontSize: style.fontSize,
      lineHeight: style.lineHeight,
      backgroundColor: style.backgroundColor,
      color: style.color,
      colorScheme: style.colorScheme,
    }
  })

const sheetHost = (page: Page) => page.locator('[data-sheet-host]')

test('opens an Excel workbook in the main pane, writes nothing, and steps Back', async ({
  page,
}) => {
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  const popups: string[] = []
  page.on('popup', (popup) => popups.push(popup.url()))
  const downloads: string[] = []
  page.on('download', (download) => downloads.push(download.suggestedFilename()))

  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, {
    'pages/Report.md': 'Started the report: [Budget workbook](assets/budget.xlsx).\n',
    'assets/budget.xlsx': { base64: WORKBOOK_BASE64 },
    [todayJournalPath()]: 'Today.\n',
  })
  await openVault(page)
  await filesSection(page).getByRole('button', { name: 'Report', exact: true }).click()
  await expect(editor(page)).toContainText('Budget workbook')

  const before = await bodyStyle(page)
  const filesBefore = await listVaultFiles(page)
  // The viewer chunk is not fetched by opening the app or a page.
  expect(requests.some((url) => /sheetRuntime|opencell/i.test(url))).toBe(false)

  const row = filesSection(page).getByRole('button', { name: 'budget.xlsx', exact: true })
  await row.click()

  const host = sheetHost(page)
  await expect(host).toBeVisible({ timeout: 20_000 })
  // The workbook's values and sheet tab render in the viewer.
  await expect(host).toContainText('Budget')
  await expect(host).toContainText('Item')
  await expect(host).toContainText('Amount')
  await expect(host).toContainText('Rent')
  await expect(host).toContainText('1200')

  // A sheet is opened in-app: no window, no download, and the viewer chunk was
  // fetched only now.
  expect(popups).toEqual([])
  expect(downloads).toEqual([])
  expect(requests.some((url) => /sheetRuntime/i.test(url))).toBe(true)
  // The open file's row carries the active marking, and the editor left the pane.
  await expect(row).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('main')).toHaveCount(0)

  // The app's own body surface is unchanged after the viewer's stylesheet loads.
  expect(await bodyStyle(page)).toEqual(before)
  // The sheet host carries Folio's parchment background and the forced light
  // Mantine colour scheme.
  await expect
    .poll(() => host.evaluate((el) => getComputedStyle(el).backgroundColor))
    .toBe('rgb(245, 244, 237)')
  await expect(host).toHaveAttribute('data-mantine-color-scheme', 'light')

  // Nothing was written: the file's bytes and the vault's file list are unchanged.
  expect(await readVaultFileBase64(page, 'assets/budget.xlsx')).toBe(WORKBOOK_BASE64)
  expect(await listVaultFiles(page)).toEqual(filesBefore)

  // An edit the viewer accepts stays in memory: it shows in the grid, the
  // file's bytes do not change, and reopening the sheet shows the stored value.
  const amount = host.locator('[data-testid="cell"][data-row="2"][data-column="2"]')
  await amount.click()
  await page.keyboard.type('999')
  const cellEditor = host.locator('input[data-testid="editor"]')
  await expect(cellEditor).toBeVisible()
  await cellEditor.fill('999')
  await cellEditor.press('Enter')
  await expect(amount).toContainText('999')
  expect(await readVaultFileBase64(page, 'assets/budget.xlsx')).toBe(WORKBOOK_BASE64)
  expect(await listVaultFiles(page)).toEqual(filesBefore)

  // Back returns to the page the row was opened from; Forward returns to the sheet.
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(editor(page)).toContainText('Budget workbook')
  await page.getByRole('button', { name: 'Forward', exact: true }).click()
  await expect(host).toBeVisible()
  await expect(host.locator('[data-testid="cell"][data-row="2"][data-column="2"]')).toContainText(
    '1200',
  )
})

test('opens a workbook from a page link and from search, without downloading', async ({ page }) => {
  const popups: string[] = []
  page.on('popup', (popup) => popups.push(popup.url()))
  const downloads: string[] = []
  page.on('download', (download) => downloads.push(download.suggestedFilename()))

  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, {
    'pages/Report.md': 'Look at [the budget](assets/budget.xlsx) now.\n',
    'assets/budget.xlsx': { base64: WORKBOOK_BASE64 },
    [todayJournalPath()]: 'Today.\n',
  })
  await openVault(page)
  await filesSection(page).getByRole('button', { name: 'Report', exact: true }).click()
  await expect(editor(page)).toContainText('Look at')

  // Ctrl+Click on the rendered link opens the sheet in the app.
  await page
    .locator('.cm-content')
    .getByText('the budget')
    .click({ modifiers: ['Control'] })
  await expect(sheetHost(page)).toBeVisible({ timeout: 20_000 })
  await expect(sheetHost(page)).toContainText('Rent')
  expect(popups).toEqual([])
  expect(downloads).toEqual([])

  // Back to the page, then open the same workbook from the search spotlight.
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(editor(page)).toContainText('Look at')
  await page.keyboard.press('Control+k')
  await page.getByRole('textbox', { name: 'Search notes' }).fill('budget')
  await page.getByRole('option', { name: 'budget.xlsx', exact: true }).click()
  await expect(sheetHost(page)).toBeVisible()
  await expect(sheetHost(page)).toContainText('Rent')
  expect(popups).toEqual([])
  expect(downloads).toEqual([])
})
