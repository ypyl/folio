import { expect, test } from '@playwright/test'
import { editor, installVaultPicker, openVault, readVaultFile, seedVault, writeVaultFile } from './helpers/vault'

// openspec/specs/editing: the open page is edited in place and autosaves to the
// vault folder.
test('editing a page autosaves it to the vault', async ({ page }) => {
  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, { 'pages/Welcome.md': 'Draft one.' })
  await openVault(page)

  await page.getByRole('button', { name: 'Welcome' }).click()
  await editor(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' Edited.')
  await expect(editor(page)).toContainText('Draft one. Edited.')

  // The edit shows unsaved, then the debounced save clears the indicator.
  await expect(page.getByText('Unsaved changes')).toBeVisible()
  await expect(page.getByText('Unsaved changes')).toHaveCount(0, { timeout: 5000 })

  // Reload and reopen: the edit reached the file.
  await page.reload()
  await page.getByRole('button', { name: 'Welcome' }).click()
  await expect(editor(page)).toContainText('Draft one. Edited.')
})

// openspec/specs/editing: typing a reference offers matching pages, and never
// inside code.
test('typing a reference completes a page and stays out of code', async ({ page }) => {
  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, {
    'pages/Welcome.md': 'Start here.',
    'pages/Reading.md': 'A page about reading.',
  })
  await openVault(page)

  await page.getByRole('button', { name: 'Welcome' }).click()
  await editor(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' #rea')

  const popup = page.locator('.cm-tooltip-autocomplete')
  await expect(popup).toBeVisible()
  await expect(popup.getByRole('option', { name: 'Reading' })).toBeVisible()

  // The popup is the app's own chrome, not CodeMirror's stock tooltip
  // (style-completion-popup): the surface is the ivory token and the active row
  // is the app's warm interactive fill, not the library's `#17c`. The selector
  // above is what the styling hangs on, so a CodeMirror upgrade that renames it
  // fails here instead of silently reverting the popup.
  await expect
    .poll(() => popup.evaluate((el) => getComputedStyle(el).backgroundColor))
    .toBe('rgb(250, 249, 245)'); // --ivory
  await expect
    .poll(() => popup.locator('li[aria-selected]').first().evaluate((el) => getComputedStyle(el).backgroundColor))
    .toBe('rgb(232, 230, 220)'); // --warm-sand

  // Enter accepts the active (first) row; the popup ignores keys for a beat
  // after it opens, so let it settle first.
  await page.waitForTimeout(200)
  await page.keyboard.press('Enter')
  await expect(editor(page)).toContainText('#Reading')

  // The same prefix inside a fenced block opens nothing.
  await page.keyboard.press('Control+End')
  await page.keyboard.type('\n```\n#rea')
  await page.waitForTimeout(400)
  await expect(page.locator('.cm-tooltip-autocomplete')).toHaveCount(0)
})

// openspec/specs/editing: the located frames are dismissed with Escape, but the
// spotlight keeps the key while it is open (dismiss-located-block-frames).
test('Escape dismisses the located frames', async ({ page }) => {
  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, { 'pages/Notes.md': '# dog\n\nBody dog\n\nMore dog\n' })
  await openVault(page)
  await expect(page.getByRole('button', { name: 'Notes' })).toBeVisible()

  await page.keyboard.press('Control+k')
  await page.getByRole('textbox', { name: 'Search notes' }).fill('dog')
  await page.getByRole('option', { name: /Notes/ }).click()

  // Every matching block is framed, one line each.
  const frames = page.locator('.folio-search-hit')
  await expect(frames).toHaveCount(3)

  // The spotlight claims Escape first: reopening and dismissing it leaves the
  // frames in place.
  await page.keyboard.press('Control+k')
  const spotlight = page.getByRole('textbox', { name: 'Search notes' })
  await expect(spotlight).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(spotlight).not.toBeVisible()
  await expect(frames).toHaveCount(3)

  // With nothing else claiming the key, Escape clears the frames.
  await page.keyboard.press('Escape')
  await expect(frames).toHaveCount(0)
})

// openspec/specs/editing: a vault image resolves as it scrolls into view
// (render-vault-images, ADR-0028). CodeMirror mounts an image's element only
// when it enters the viewport, so the pane must re-register images on a render
// with no document change; without that, a scrolled-to image keeps its raw
// vault path and shows as broken.
test('a vault image resolves as it scrolls into view', async ({ page }) => {
  await installVaultPicker(page)
  await page.goto('/')
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    for await (const [name] of root.entries()) await root.removeEntry(name, { recursive: true })
    const assets = await root.getDirectoryHandle('assets', { create: true })
    const pages = await root.getDirectoryHandle('pages', { create: true })

    const png = await new Promise<Uint8Array>((resolve) => {
      const canvas = document.createElement('canvas')
      canvas.width = 8
      canvas.height = 8
      canvas.getContext('2d')!.fillRect(0, 0, 8, 8)
      canvas.toBlob(async (blob) => resolve(new Uint8Array(await blob!.arrayBuffer())), 'image/png')
    })

    let body = ''
    for (let i = 0; i < 15; i++) {
      const file = await assets.getFileHandle(`shot-${i}.png`, { create: true })
      const writable = await file.createWritable()
      await writable.write(png)
      await writable.close()
      // Tall filler so each image sits a screen apart.
      body += `\n\n![shot ${i}](assets/shot-${i}.png)\n\n${'filler\n'.repeat(30)}`
    }
    const pageFile = await pages.getFileHandle('Shots.md', { create: true })
    const writable = await pageFile.createWritable()
    await writable.write(body)
    await writable.close()
  })
  await openVault(page)
  await page.getByRole('button', { name: 'Shots' }).click()

  // Every image the editor mounts while scrolling shows vault bytes, not the
  // path the browser cannot fetch. Resolution is async, so wait for the mounted
  // set to settle instead of sampling the moment the scroll returns.
  const pane = page.locator('main')
  for (let step = 0; step < 5; step++) {
    await pane.evaluate((el) => el.scrollBy(0, 900))
    await expect
      .poll(
        async () => {
          const sources = await page
            .locator('.folio-image img')
            .evaluateAll((imgs) => imgs.map((img) => img.getAttribute('src') ?? ''))
          return sources.length > 0 && sources.every((src) => src.startsWith('blob:'))
        },
        { message: 'every mounted vault image resolves to a blob URL' },
      )
      .toBe(true)
  }
})

// openspec/specs/editing: a drag across code is visible. The editor paints the
// selection into a layer of its own, and a code surface (a block's panel, an
// inline pill) is an opaque fill over the text, so a layer behind the content
// left the selection hidden there. The theme lifts it above the text and
// multiplies it in, which is what this pins.
test('a selection inside a code block is visible', async ({ page }) => {
  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, { 'pages/Notes.md': 'Above.\n\n```js\nconst a = 1\n```\n' })
  await openVault(page)
  await page.getByRole('button', { name: 'Notes' }).click()

  const codeLine = page.locator('.folio-cm-code', { hasText: 'const a = 1' })
  await codeLine.click()
  await page.keyboard.press('Home')
  await page.keyboard.press('Shift+End')

  const layer = page.locator('.cm-selectionLayer')
  await expect(layer).toHaveCount(1)
  await expect
    .poll(() => layer.evaluate((el) => getComputedStyle(el).mixBlendMode))
    .toBe('multiply')
  await expect
    .poll(() => layer.evaluate((el) => getComputedStyle(el).zIndex))
    .toBe('2')
})

// openspec/specs/editing: the selection layer sits above the text so its tint
// reads over code panels and inline pills, which means it must stay inert to
// the pointer. Without that, a drag or click inside an existing selection
// landed on the layer instead of the editor, leaving the old selection in place.
test('a drag inside an existing selection replaces it', async ({ page }) => {
  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, { 'pages/Notes.md': 'first line words\nsecond line words\n' })
  await openVault(page)
  await page.getByRole('button', { name: 'Notes' }).click()
  await expect(editor(page)).toContainText('first line words')

  const selectionText = (): Promise<string> =>
    page.evaluate(() => window.getSelection()?.toString() ?? '')

  await editor(page).click()
  await page.keyboard.press('Control+a')
  await expect.poll(selectionText).toContain('second line words')

  // Drag within the first line, starting inside the existing selection.
  const first = (await editor(page).locator('.cm-line').first().boundingBox())!
  await page.mouse.move(first.x + 2, first.y + 8)
  await page.mouse.down()
  await page.mouse.move(first.x + 80, first.y + 8, { steps: 5 })
  await page.mouse.up()
  const dragged = await selectionText()
  expect(dragged.length).toBeGreaterThan(0)
  expect(dragged).not.toContain('second line')

  // A plain click inside the selection collapses it to a caret.
  await page.mouse.click(first.x + 40, first.y + 8)
  expect(await selectionText()).toBe('')
})

// openspec/specs/editing: a dropped file is copied into the vault and linked,
// never read into the page. CodeMirror's own drop handler reads every dropped
// file as text, so a readable one (a certificate, an exported key) landed in
// the page beside its link as well as in `assets/`.
test('dropping a text file attaches it and does not insert its contents', async ({ page }) => {
  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, { 'pages/Welcome.md': 'Start here.' })
  await openVault(page)
  await page.getByRole('button', { name: 'Welcome' }).click()

  const pem = '-----BEGIN CERTIFICATE-----\nMIIBszCCAVmgAwIBAgIUQ\n-----END CERTIFICATE-----\n'
  const dataTransfer = await page.evaluateHandle((contents) => {
    const dt = new DataTransfer()
    dt.items.add(new File([contents], 'cert.pem', { type: 'application/x-pem-file' }))
    return dt
  }, pem)

  const box = (await editor(page).boundingBox())!
  await editor(page).dispatchEvent('drop', {
    dataTransfer,
    clientX: box.x + box.width / 2,
    clientY: box.y + box.height / 2,
  })

  await expect(editor(page)).toContainText('[cert](assets/cert.pem)')
  expect(await editor(page).innerText()).not.toContain('BEGIN CERTIFICATE')

  // The bytes landed in the vault, not in the page.
  const landed = await page.evaluate(async () => {
    const assets = await (await navigator.storage.getDirectory()).getDirectoryHandle('assets')
    const file = await (await assets.getFileHandle('cert.pem')).getFile()
    return file.text()
  })
  expect(landed).toBe(pem)
})

// openspec/specs/references (disallow-unwritable-file-names): a name the folder
// cannot hold is not a reference. The reported case typed `#[[Interview - Amjad
// A. | Bkdkfd]]`, clicked it, and every save of the blank page it opened failed
// in the browser with "Name is not allowed". The token must stay text, and the
// note holding it must save.
test('a reference with a name the folder cannot hold stays text and saves', async ({ page }) => {
  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, { 'pages/Welcome.md': 'Start here.' })
  await openVault(page)
  await page.getByRole('button', { name: 'Welcome' }).click()

  await editor(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' #[[Interview - Amjad A. | Bkdkfd]] and #[[Reading list]]')
  await expect(editor(page)).toContainText('#[[Interview - Amjad A. | Bkdkfd]]')

  // Only the writable name is a reference badge.
  const chips = page.locator('.cm-content .ref')
  await expect(chips).toHaveCount(1)
  await expect(chips).toHaveText('#[[Reading list]]')

  // The save lands, no file is created for the impossible name, and nothing
  // reported a failure.
  await expect(page.getByText('Unsaved changes')).toHaveCount(0, { timeout: 5000 })
  expect(await readVaultFile(page, 'pages/Welcome.md')).toContain(
    '#[[Interview - Amjad A. | Bkdkfd]]',
  )
  expect(await readVaultFile(page, 'pages/Interview - Amjad A. | Bkdkfd.md')).toBe('')
  await expect(page.getByText('Save failed')).toHaveCount(0)
})

// openspec/specs/editing: a bare URL reads as a link and opens on Ctrl+Click
// while a plain click only edits; the file keeps exactly the characters typed.
test('a bare URL opens on Ctrl+Click and a plain click only edits', async ({ page }) => {
  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, { 'pages/Links.md': 'Read https://example.com/folio when you can.\n' })
  await openVault(page)
  await page.getByRole('button', { name: 'Links', exact: true }).click()
  await expect(editor(page)).toContainText('Read')

  const url = page.locator('.cm-content .folio-cm-url')
  await expect(url).toHaveText('https://example.com/folio')
  // The app's link ink, not the body text: the characters are unchanged.
  const ink = await url.evaluate((el) => getComputedStyle(el).color)
  expect(ink).not.toBe(
    await editor(page).evaluate((el) => getComputedStyle(el).color),
  )

  // A plain press places the caret and opens nothing.
  const popups: string[] = []
  page.on('popup', (popup) => popups.push(popup.url()))
  await url.click()
  await page.waitForTimeout(300)
  expect(popups).toEqual([])

  // Ctrl+Click opens the target in a new window and leaves the app where it is.
  const [tab] = await Promise.all([page.waitForEvent('popup'), url.click({ modifiers: ['Control'] })])
  expect(tab.url()).toBe('https://example.com/folio')
  await tab.close()
  await expect(editor(page)).toContainText('Read https://example.com/folio when you can.')
  expect(await readVaultFile(page, 'pages/Links.md')).toBe(
    'Read https://example.com/folio when you can.\n',
  )
})

// openspec/specs/editing: pasting inserts the clipboard's plain text verbatim,
// with no interpretation of what it looks like.
test('paste inserts the clipboard’s text literally', async ({ page }) => {
  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, { 'pages/Paste.md': 'Start here.\n' })
  await openVault(page)
  await page.getByRole('button', { name: 'Paste', exact: true }).click()
  await expect(editor(page)).toContainText('Start here.')

  await editor(page).click()
  await page.keyboard.press('Control+End')
  // A clipboard carrying both plain text and HTML: the text is what lands, and
  // its Markdown is inserted as written rather than interpreted.
  await page.evaluate(() => {
    const transfer = new DataTransfer()
    transfer.setData('text/plain', '\n# Not a heading\n\n`code` and **bold**')
    transfer.setData('text/html', '<h1>Formatted</h1><p>Other text</p>')
    document
      .querySelector('.cm-content')!
      .dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }),
      )
  })

  // The editor shows the pasted Markdown as text: the heading's `#` is there,
  // and none of the HTML arrived.
  await expect(editor(page)).toContainText('# Not a heading')
  await expect(editor(page)).toContainText('and **bold**')
  expect(await editor(page).innerText()).not.toContain('Formatted')

  // The saved file holds it as typed, and a reopen shows the same text.
  await expect
    .poll(() => readVaultFile(page, 'pages/Paste.md'))
    .toContain('# Not a heading\n\n`code` and **bold**')
  await page.reload()
  await page.getByRole('button', { name: 'Paste', exact: true }).click()
  await expect(editor(page)).toContainText('# Not a heading')
})

// openspec/specs/editing: a rendered table shows its Markdown source when
// pressed, and renders again once the caret leaves it.
test('a press on a rendered table shows its source', async ({ page }) => {
  await installVaultPicker(page)
  await page.goto('/')
  const body = 'lead\n\n| Name | Count |\n| --- | ---: |\n| a | 1 |\n\ntail\n'
  await seedVault(page, { 'pages/Table.md': body })
  await openVault(page)
  await page.getByRole('button', { name: 'Table', exact: true }).click()

  const table = editor(page).locator('table')
  await expect(table).toBeVisible()
  await expect(editor(page)).not.toContainText('| Name | Count |')

  // A press on the widget lands on a table edge; both edges count as on it.
  await table.locator('td').first().click()
  await expect(table).toHaveCount(0)
  await expect(editor(page)).toContainText('| Name | Count |')

  await page.keyboard.press('Control+Home')
  await expect(editor(page).locator('table')).toBeVisible()
})

// openspec/specs/editing (warn-a-dirty-page-changed-elsewhere, released by
// release-the-elsewhere-edit-signal): the elsewhere-edit signal names a page
// whose unsaved edits started from text the file no longer holds, and its
// label takes the file's text back. Shipped in every build, so the flow needs
// no switch to flip.
test('an outside edit under a dirty draft is named, and taking it writes nothing', async ({
  page,
}) => {
  await installVaultPicker(page)
  await page.goto('/')
  await seedVault(page, { 'pages/Welcome.md': 'Draft one.' })
  await openVault(page)

  await page.getByRole('button', { name: 'Welcome' }).click()
  await editor(page).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' Local.')
  await expect(page.getByText('Unsaved changes')).toBeVisible()

  // Another tab rewrites the file under the unsaved edit, and the window
  // regaining focus is the refresh that reads the folder again.
  await writeVaultFile(page, 'pages/Welcome.md', 'Rewritten outside the app.')
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  // One more keystroke re-arms the debounced save: the app's own write is a
  // full second away from now, so the conflict the scan publishes is on the
  // bar long enough to be seen and pressed, and taking the file's text leaves
  // the pending flush a compare-skip that writes nothing.
  await page.keyboard.type(' More.')

  // The bar names the conflict, and its label is the control.
  const control = page.getByRole('button', { name: 'Edited elsewhere, take the version on disk' })
  await expect(control).toBeVisible()
  await expect(page.getByText('Unsaved changes')).toHaveCount(0)

  // Taking the file's text reseeds the pane from the folder and writes nothing.
  await control.click()
  await expect(editor(page)).toContainText('Rewritten outside the app.')
  await expect(page.getByText('Edited elsewhere')).toHaveCount(0)
  await expect
    .poll(() => readVaultFile(page, 'pages/Welcome.md'))
    .toBe('Rewritten outside the app.')
})
