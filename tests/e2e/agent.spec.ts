import { expect, test } from '@playwright/test'
import { installVaultPicker, openVault, seedVault } from './helpers/vault'

// The dev build registers a service worker (vite-plugin-pwa, devOptions.enabled),
// and a cached bundle would answer a page load with code the run did not build.
test.use({ serviceWorkers: 'block' })

// openspec/specs/agent-activity + agent-tools (release-agent-tools): the
// surface ships in every build, so the record's control renders with no switch
// to flip and the rail's bottom group keeps exactly one control.
test('the agent record renders with no switch to flip', async ({ page }) => {
  await installVaultPicker(page)
  await page.goto('/')

  const bar = page.locator('footer')
  const record = bar.getByRole('button', { name: /^agent: / })
  await expect(record).toBeVisible()
  await expect(record).toContainText('agent: 0')

  // The record is a disclosure: it opens above the bar and lists what happened,
  // and Escape closes it without taking the user's place.
  await record.click()
  const panel = page.getByRole('group', { name: 'Agent activity' })
  await expect(panel).toBeVisible()
  await expect(panel).toContainText('No agent actions this session.')
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)

  // The retired switch leaves no control behind: the rail's bottom group keeps
  // its one control, and nothing sits between the entries and it.
  const rail = page.locator('#folder-rail')
  await expect(rail.getByRole('button', { name: 'Experimental features' })).toHaveCount(0)
  const controls = rail.locator('button, a')
  await expect(controls.last()).toHaveAccessibleName('Send feedback on GitHub')
})

// A tool call from the page, with a fake model-context interface standing in for
// the agent (the app's own registration is exercised against a real one below).
// The point is the app's path, not the protocol: the edit lands in the document
// the user is looking at, and the record says what happened.
test('a tool call changes the page and the record names it', async ({ page }) => {
  await installVaultPicker(page)
  await page.addInitScript(() => {
    // The dev build runs under StrictMode, which mounts the app's effects twice:
    // the first registration is aborted and its tools retire, so the bridge
    // drops a tool when its controller's signal fires and keeps only the live
    // set, exactly as the browser's own interface does.
    const tools = new Map<string, { execute: (input: unknown) => unknown }>()
    Object.defineProperty(document, 'modelContext', {
      configurable: true,
      value: {
        registerTool: (
          tool: { name: string; execute: (input: unknown) => unknown },
          options?: { signal?: AbortSignal },
        ) => {
          tools.set(tool.name, tool)
          options?.signal?.addEventListener('abort', () => tools.delete(tool.name))
        },
      },
    })
    Object.defineProperty(window, '__agent', {
      configurable: true,
      value: {
        names: () => Array.from(tools.keys()),
        call: (name: string, input: unknown) => tools.get(name)!.execute(input),
      },
    })
  })
  await page.goto('/')
  // A folder, because a write needs a vault: the tool answers no-vault without
  // one, and this test is about what it does with one.
  await seedVault(page, { 'pages/Inbox.md': 'A place to drop thoughts.' })
  await openVault(page)
  await page.locator('.cm-content').waitFor()

  // The surface ships: the page registered its tools on load.
  await expect
    .poll(async () =>
      page.evaluate(
        () => (window as unknown as { __agent: { names: () => string[] } }).__agent.names().length,
      ),
    )
    .toBe(12)

  // Create a page that is not open, through the app's write path, then open it.
  const created = await page.evaluate(() =>
    (
      window as unknown as { __agent: { call: (n: string, i: unknown) => Promise<unknown> } }
    ).__agent.call('create_note', { name: 'Field notes', text: 'Observed on the walk.' }),
  )
  expect(created).toMatchObject({ ok: true, path: 'pages/Field notes.md' })

  const files = page.locator('details', { has: page.locator('summary', { hasText: 'Files' }) })
  await files.getByRole('button', { name: 'Field notes', exact: true }).click()
  await expect(page.locator('.cm-content')).toContainText('Observed on the walk.')

  // The record names the action and the page it touched.
  await page
    .locator('footer')
    .getByRole('button', { name: /^agent: 1/ })
    .click()
  const panel = page.getByRole('group', { name: 'Agent activity' })
  await expect(panel).toContainText('create_note')
  await expect(panel).toContainText('pages/Field notes.md')
})
