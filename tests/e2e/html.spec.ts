import http from 'node:http'
import type { AddressInfo } from 'node:net'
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

// openspec/specs/html: an HTML file opens in the main pane through the lazily
// loaded @ypyl/openhtml viewer, renders inert, writes nothing, and leaves the
// app's own surfaces untouched. Playwright runs the dev server with VITE_HTML=1
// so the real viewer is exercised while the shipped build hides it.

const DATA_IMAGE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

function htmlDocument(remoteBase = 'https://remote.invalid'): string {
  return [
    '<!doctype html>',
    '<html><head><title>Quarterly report</title>',
    `<base href="${remoteBase}/base/">`,
    `<link rel="stylesheet" href="${remoteBase}/style.css">`,
    '<style>',
    `  @import url("${remoteBase}/import.css");`,
    '  body { margin: 16px; color: rgb(20, 40, 80); }',
    '  .lead { color: rgb(120, 30, 30); }',
    '  .bg { background-image: url("' + remoteBase + '/bg.png"); }',
    '  table { border-collapse: collapse; }',
    '  td, th { border: 1px solid rgb(120, 120, 120); padding: 4px 8px; }',
    '</style></head>',
    '<body>',
    '  <h1>Quarterly report</h1>',
    '  <p class="lead">Styled paragraph with <strong>bold</strong> text.</p>',
    '  <p id="unicode">Zażółć gęślą jaźń</p>',
    '  <div class="bg">background</div>',
    '  <table><tr><th>Item</th><th>Amount</th></tr><tr><td>Rent</td><td>1200</td></tr></table>',
    `  <img id="data" alt="pixel" src="${DATA_IMAGE}">`,
    `  <img id="remote" alt="remote" src="${remoteBase}/pixel.png">`,
    '  <img id="relative" alt="chart" src="assets/chart.png">',
    `  <iframe src="${remoteBase}/frame.html"></iframe>`,
    `  <object data="${remoteBase}/object.bin"></object>`,
    `  <embed src="${remoteBase}/embed.bin">`,
    '  <a href="https://remote.invalid/page">external link</a>',
    '  <form action="https://remote.invalid/form"><button>Send</button></form>',
    '  <script>window.top.__ran = true; document.body.append("SCRIPT RAN")</script>',
    '  <img src="x" onerror="window.top.__ran = true">',
    '</body></html>',
  ].join('\n')
}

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

const htmlHost = (page: Page) => page.locator('[data-html-host]')
const htmlFrame = (page: Page) => page.frameLocator('[data-html-host] iframe')

/** A local HTTP listener that records any request made to it. */
async function localListener(): Promise<{
  base: string
  hits: string[]
  close: () => Promise<void>
}> {
  const hits: string[] = []
  const server = http.createServer((request, response) => {
    hits.push(request.url ?? '')
    response.writeHead(200, { 'content-type': 'image/gif' })
    response.end()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    base: `http://127.0.0.1:${port}`,
    hits,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve())
      }),
  }
}

test("An HTML file renders its text and styles; embedded images show from the file; a relative vault image loads nothing; the HTML view does not change the app's surfaces; opening an HTML file writes nothing", async ({
  page,
}) => {
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, {
    'pages/Report.md': 'See [report](assets/report.html).\n',
    'assets/report.html': htmlDocument(),
    'assets/chart.png': 'png bytes',
    [todayJournalPath()]: 'Today.\n',
  })
  await openVault(page)
  await filesSection(page).getByRole('button', { name: 'Report', exact: true }).click()
  await expect(editor(page)).toContainText('See')

  const before = await bodyStyle(page)
  const filesBefore = await listVaultFiles(page)
  // The viewer chunk is not fetched by opening the app or a page.
  expect(requests.some((url) => /htmlRuntime/i.test(url))).toBe(false)

  const row = filesSection(page).getByRole('button', { name: 'report.html', exact: true })
  await row.click()
  const host = htmlHost(page)
  await expect(host).toBeVisible({ timeout: 20_000 })

  const frame = htmlFrame(page)
  await expect(frame.locator('h1')).toHaveText('Quarterly report')
  await expect(frame.locator('#unicode')).toHaveText('Zażółć gęślą jaźń')
  await expect(frame.locator('table')).toContainText('Rent')
  await expect(frame.locator('table')).toContainText('1200')
  await expect(frame.locator('.lead')).toHaveCSS('color', 'rgb(120, 30, 30)')
  await expect
    .poll(() => frame.locator('#data').evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0)
  // The relative vault image lost its address: it neither loads nor requests.
  await expect(frame.locator('#relative')).toHaveCount(1)
  expect(
    await frame.locator('#relative').evaluate((img) => (img as HTMLImageElement).naturalWidth),
  ).toBe(0)
  await expect(frame.locator('#relative')).not.toHaveAttribute('src')
  expect(requests.some((url) => /assets\/chart\.png/.test(url))).toBe(false)

  // The viewer was fetched only now, the row is active, and the editor left.
  expect(requests.some((url) => /htmlRuntime/i.test(url))).toBe(true)
  await expect(row).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('main')).toHaveCount(0)

  // The app's own body surface is unchanged.
  expect(await bodyStyle(page)).toEqual(before)

  // Nothing was written.
  expect(await readVaultFileBase64(page, 'assets/report.html')).toBe(
    Buffer.from(htmlDocument()).toString('base64'),
  )
  expect(await listVaultFiles(page)).toEqual(filesBefore)
})

test('A script in an HTML file does not run and a remote image in an HTML file is not fetched', async ({
  page,
}) => {
  const listener = await localListener()
  const dialogs: string[] = []
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.message())
    void dialog.dismiss()
  })
  try {
    await installVaultPicker(page)
    await page.goto('/')
    await seedVault(page, {
      'pages/Report.md': 'See [report](assets/report.html).\n',
      'assets/report.html': htmlDocument(listener.base),
      [todayJournalPath()]: 'Today.\n',
    })
    await openVault(page)
    await filesSection(page).getByRole('button', { name: 'Report', exact: true }).click()
    await filesSection(page).getByRole('button', { name: 'report.html', exact: true }).click()
    await expect(htmlHost(page)).toBeVisible({ timeout: 20_000 })

    const frame = htmlFrame(page)
    await expect(frame.locator('h1')).toHaveText('Quarterly report')
    await expect(htmlHost(page).locator('iframe')).toHaveAttribute('sandbox', 'allow-same-origin')
    // No script ran and active content is gone.
    expect(await page.evaluate(() => (window as { __ran?: boolean }).__ran ?? null)).toBeNull()
    await expect(frame.locator('body')).not.toContainText('SCRIPT RAN')
    await expect(frame.locator('script')).toHaveCount(0)
    await expect(frame.locator('button')).toHaveCount(0)
    await expect(frame.locator('form')).toHaveCount(0)
    await expect(frame.locator('base, link, iframe, object, embed')).toHaveCount(0)
    expect(dialogs).toEqual([])
    // No remote content was fetched and no notice offers a dead opt-in.
    await page.waitForTimeout(400)
    expect(listener.hits).toEqual([])
    await expect(page.getByText('Remote content is blocked for this message.')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Show remote content' })).toHaveCount(0)
  } finally {
    await listener.close()
  }
})

test('A link in an HTML file opens outside the view', async ({ page }) => {
  await page.context().route('https://remote.invalid/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><title>outside</title><p>outside</p>',
    }),
  )
  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, {
    'pages/Report.md': 'See [report](assets/report.html).\n',
    'assets/report.html': htmlDocument(),
    [todayJournalPath()]: 'Today.\n',
  })
  await openVault(page)
  await filesSection(page).getByRole('button', { name: 'Report', exact: true }).click()
  await filesSection(page).getByRole('button', { name: 'report.html', exact: true }).click()
  await expect(htmlHost(page)).toBeVisible({ timeout: 20_000 })

  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    htmlFrame(page).getByText('external link', { exact: true }).click(),
  ])
  await expect.poll(() => popup.url()).toBe('https://remote.invalid/page')
  expect(await popup.evaluate(() => window.opener)).toBeNull()
  await popup.close()
  await expect(htmlHost(page)).toBeVisible()
})

test('opens an HTML file from a page link and a search result without downloading', async ({
  page,
}) => {
  const popups: string[] = []
  const downloads: string[] = []
  page.on('popup', (popup) => popups.push(popup.url()))
  page.on('download', (download) => downloads.push(download.suggestedFilename()))

  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, {
    'pages/Report.md': 'Look at [the report](assets/report.html) now.\n',
    'assets/report.html': htmlDocument(),
    [todayJournalPath()]: 'Today.\n',
  })
  await openVault(page)
  await filesSection(page).getByRole('button', { name: 'Report', exact: true }).click()
  await expect(editor(page)).toContainText('Look at')

  // Ctrl+Click on the rendered link opens the HTML view in the app.
  await page
    .locator('.cm-content')
    .getByText('the report')
    .click({ modifiers: ['Control'] })
  await expect(htmlHost(page)).toBeVisible({ timeout: 20_000 })
  await expect(htmlFrame(page).locator('h1')).toHaveText('Quarterly report')

  // Back to the page, then open the file from a search result.
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(editor(page)).toContainText('Look at')
  await page.keyboard.press('Control+k')
  await page.getByRole('textbox', { name: 'Search notes' }).fill('report.html')
  await page.getByRole('option', { name: 'report.html', exact: true }).click()
  await expect(htmlHost(page)).toBeVisible()
  await expect(htmlFrame(page).locator('h1')).toHaveText('Quarterly report')

  expect(popups).toEqual([])
  expect(downloads).toEqual([])
})
