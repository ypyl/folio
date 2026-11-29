import { chromium, expect, test } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

// The consumer direction of the surface (release-agent-tools): a real unpacked
// extension (fixtures/agent-extension) reaches the tools the app registers,
// calls them the way an agent behind the user would, and the app performs its
// own actions. Nothing here is a fake: the extension wraps the browser's own
// model-context interface, the app registers its eleven tools through it, and
// the guided demo (ADR-0034) supplies the vault the writes need.
//
// The agent works on a page it creates, not on the demo's journal: the demo
// auto-opens today's journal on an unpredictable schedule and materializes its
// reminders into whatever opens (ADR-0034), while a freshly created page is a
// closed page whose write-through is deterministic.
//
// A browser without the interface skips, because the trial is Chrome's and the
// surface is a no-op everywhere else.
test('a browser extension consumes the agent tool surface', async () => {
  const extensionPath = path.resolve('tests/e2e/fixtures/agent-extension')
  const profile = mkdtempSync(path.join(tmpdir(), 'folio-agent-'))
  const browser = await chromium.launchPersistentContext(profile, {
    // A content script in the page's MAIN world needs the extension host.
    headless: false,
    timezoneId: 'UTC',
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
      '--enable-features=WebMCP',
    ],
  })
  try {
    const page = browser.pages()[0] ?? (await browser.newPage())
    await page.goto(test.info().project.use.baseURL as string)

    // The extension's bridge exists: its content script ran in the page's world.
    await page.waitForFunction(() => window.__agentExt !== undefined)

    // A browser without the interface registers nothing (agent-tools spec),
    // so there is nothing for a consumer to consume here.
    const hasApi = await page.evaluate(() => {
      const nav = (navigator as unknown as { modelContext?: { registerTool?: unknown } })
        .modelContext
      const doc = (document as unknown as { modelContext?: { registerTool?: unknown } })
        .modelContext
      return typeof nav?.registerTool === 'function' || typeof doc?.registerTool === 'function'
    })
    test.skip(!hasApi, 'this browser build exposes no model-context interface')

    // The guided demo supplies the in-memory vault, and the surface ships in
    // every build, so the tools are already registered on mount.
    await page.getByRole('button', { name: 'Open the guided demo' }).click()
    await page.locator('.cm-content').waitFor()
    await expect
      .poll(async () =>
        page.evaluate(
          () => (window as unknown as { __agentExt: { names: () => string[] } }).__agentExt.names().length,
        ),
      )
      .toBe(11)

    // The agent creates a page of its own, then works with its tasks.
    const created = await page.evaluate(() =>
      (window as unknown as {
        __agentExt: { call: (n: string, i: unknown) => Promise<{ ok: boolean; path: string }> }
      }).__agentExt.call('create_note', { name: 'Agent errands', text: 'For the agent to fill.' }),
    )
    expect(created).toMatchObject({ ok: true, path: 'pages/Agent errands.md' })

    const added = await page.evaluate(() =>
      (window as unknown as {
        __agentExt: { call: (n: string, i: unknown) => Promise<{ ok: boolean; added: number }> }
      }).__agentExt.call('add_task', { name: 'Agent errands', text: 'buy milk' }),
    )
    expect(added).toMatchObject({ ok: true, added: 1 })

    await page.evaluate(() =>
      (window as unknown as { __agentExt: { call: (n: string, i: unknown) => Promise<unknown> } })
        .__agentExt.call('open_note', { name: 'Agent errands' }),
    )
    await expect(page.locator('.cm-content')).toContainText('For the agent to fill.')
    await expect(page.locator('.cm-content')).toContainText('buy milk')

    // The marker toggles the way a checkbox press does, visibly in the editor.
    const ticked = await page.evaluate(() =>
      (window as unknown as { __agentExt: { call: (n: string, i: unknown) => Promise<unknown> } })
        .__agentExt.call('tick_task', { name: 'Agent errands', text: 'buy milk' }),
    )
    expect(ticked).toMatchObject({ ok: true })
    await page.waitForFunction(() => {
      const boxes = Array.from(document.querySelectorAll('.cm-content input[type=checkbox]'))
      return boxes.some((box) => box.checked)
    })

    // A task that is not there fails loudly, writing nothing.
    const missing = await page.evaluate(() =>
      (window as unknown as {
        __agentExt: { call: (n: string, i: unknown) => Promise<{ ok: boolean; error: string }> }
      }).__agentExt.call('tick_task', { name: 'Agent errands', text: 'not in the page' }),
    )
    expect(missing).toMatchObject({ ok: false, error: 'not-found' })

    // The record names every write the agent made on the user's behalf.
    const record = page.locator('footer').getByRole('button', { name: /^agent: 3/ })
    await record.click()
    const panel = page.getByRole('group', { name: 'Agent activity' })
    await expect(panel).toBeVisible()
    await expect(panel).toContainText('create_note')
    await expect(panel).toContainText('add_task')
    await expect(panel).toContainText('tick_task')
    await expect(panel).toContainText('pages/Agent errands.md')
  } finally {
    await browser.close()
    rmSync(profile, { recursive: true, force: true })
  }
})
