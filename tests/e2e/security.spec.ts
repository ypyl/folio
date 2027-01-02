import { expect, test, type Page } from '@playwright/test'
import { editor, filesSection, installVaultPicker, openVault, seedVault } from './helpers/vault'

// openspec/specs/security: untrusted vault content stays inert. A note cannot
// make the app fetch a remote image, put a script link into a slide, or link
// outside the vault folder.

/** Count requests to the test's remote host and refuse them so the run never
 *  depends on a real network. */
async function watchRemote(page: Page): Promise<string[]> {
  const hits: string[] = []
  await page.route('https://remote.invalid/**', (route) => {
    hits.push(route.request().url())
    return route.abort()
  })
  return hits
}

async function present(page: Page, name: string): Promise<void> {
  await filesSection(page).getByRole('button', { name, exact: true }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Present', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Presentation' })).toBeVisible()
}

const deck = (page: Page) => page.getByRole('dialog', { name: 'Presentation' })

test('a remote image makes no request in the editor, a table cell, or a slide', async ({
  page,
}) => {
  const hits = await watchRemote(page)
  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, {
    'pages/Remote.md': [
      '# Remote',
      '',
      '![tracker](https://remote.invalid/pixel.png)',
      '',
      '| Column |',
      '| --- |',
      '| ![cellalt](https://remote.invalid/cell.png) |',
      '',
      '---',
      '',
      '![slidealt](https://remote.invalid/slide.png)',
      '',
    ].join('\n'),
  })
  await openVault(page)
  await filesSection(page).getByRole('button', { name: 'Remote', exact: true }).click()

  // The editor leaves the remote reference as its Markdown source.
  await expect(editor(page)).toContainText('![tracker](https://remote.invalid/pixel.png)')
  await expect(editor(page).locator('img[src*="remote.invalid"]')).toHaveCount(0)

  // A rendered table cell shows the alt text instead of loading the image.
  await expect(editor(page).locator('table')).toBeVisible()
  await expect(editor(page).locator('td')).toContainText('cellalt')
  await expect(editor(page).locator('table img')).toHaveCount(0)

  // The deck's slide shows the alt text too.
  await present(page, 'Remote')
  await expect(deck(page)).toContainText('cellalt')
  await expect(deck(page).locator('img[src*="remote.invalid"]')).toHaveCount(0)
  await deck(page).getByRole('button', { name: 'Next slide' }).click()
  await expect(deck(page)).toContainText('slidealt')
  await expect(deck(page).locator('img[src*="remote.invalid"]')).toHaveCount(0)

  await page.waitForTimeout(300)
  expect(hits).toEqual([])
})

test('a mermaid label naming a remote image draws without fetching it', async ({ page }) => {
  const hits = await watchRemote(page)
  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, {
    'pages/Flow.md': [
      '# Flow',
      '',
      '```mermaid',
      'flowchart TD',
      '  A["<img src=\'https://remote.invalid/m.png\'>"] --> B',
      '```',
      '',
    ].join('\n'),
  })
  await openVault(page)
  await filesSection(page).getByRole('button', { name: 'Flow', exact: true }).click()

  const drawn = page.locator('figure.folio-diagram[data-state="drawn"]')
  await expect(drawn).toBeVisible({ timeout: 20_000 })
  await expect(drawn.locator('svg')).toBeVisible()
  await expect(drawn.locator('img')).toHaveCount(0)
  await page.waitForTimeout(300)
  expect(hits).toEqual([])
})

test('a control-character script link renders as text on a slide', async ({ page }) => {
  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, {
    'pages/Link.md': '# Link\n\n[click](\u0001javascript:window.__pwned=true)\n',
  })
  await openVault(page)
  await filesSection(page).getByRole('button', { name: 'Link', exact: true }).click()
  await present(page, 'Link')

  await expect(deck(page)).toContainText('click')
  await expect(deck(page).locator('a[href^="javascript"]')).toHaveCount(0)
  await expect(deck(page).locator('a')).toHaveCount(0)
  await deck(page).getByText('click', { exact: true }).click()
  expect(await page.evaluate(() => (window as { __pwned?: boolean }).__pwned ?? false)).toBe(false)
})

test('a vault link with a traversal path opens nothing', async ({ page }) => {
  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, {
    'pages/Traverse.md': [
      '# Traverse',
      '',
      '[outside](../outside.pdf)',
      '',
      '[encoded](assets/%2e%2e/outside.pdf)',
      '',
    ].join('\n'),
  })
  await openVault(page)
  await filesSection(page).getByRole('button', { name: 'Traverse', exact: true }).click()

  const popups: string[] = []
  let downloaded = false
  page.on('popup', (popup) => popups.push(popup.url()))
  page.on('download', () => (downloaded = true))
  await editor(page)
    .getByText('outside', { exact: true })
    .click({ modifiers: ['Control'] })
  await editor(page)
    .getByText('encoded', { exact: true })
    .click({ modifiers: ['Control'] })
  await page.waitForTimeout(400)
  expect(popups).toEqual([])
  expect(downloaded).toBe(false)
})
