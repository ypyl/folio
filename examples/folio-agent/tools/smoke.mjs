// The extension's end-to-end smoke, against a real Chromium and a real Folio
// dev server, with a mock standing in for the model endpoint so no real key
// is needed:
//
//   folio tab   -> the extension's MAIN script sees the 12 registered tools
//   panel page  -> the first-run key form saves key/endpoint/model
//   chat send   -> the panel lists Folio's tools, the mock model answers with
//                  one add_task tool call, the panel executes it through the
//                  relay, Folio writes the page, the mock answers with words
//   folio tab   -> the page exists, the record names the write
//
// Nothing is faked on the Folio side: the vault write goes through the app's
// real registration and write path.
//
// Run: npm run smoke   (from this folder; the Folio checkout is the repo it
// lives in, override with FOLIO_DIR)

import { spawn } from 'node:child_process'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { rmSync } from 'node:fs'
import { chromium } from '@playwright/test'

const here = path.dirname(fileURLToPath(import.meta.url))
const extensionPath = path.resolve(here, '..')
const FOLIO_DIR = process.env.FOLIO_DIR ?? path.resolve(here, '..', '..', '..')

const failures = []
const check = (label, condition) => {
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${label}`)
  if (!condition) failures.push(label)
}

const waitFor = async (probe, label, timeout = 30000) => {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const value = await probe()
    if (value) return value
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error(`timeout waiting for ${label}`)
}

/** A free-port Folio dev server, swept like the repo's own e2e rules say. */
async function startFolio() {
  const server = spawn('npm', ['run', 'dev:test'], { shell: true, cwd: FOLIO_DIR })
  let baseURL = null
  let banner = ''
  server.stdout.on('data', (chunk) => {
    // oxlint-disable-next-line no-control-regex -- Vite colours its banner
    const text = chunk.toString().replace(/\x1b\[[0-9;]*m/g, '')
    banner += text
    const match = text.match(/Local:\s+http:\/\/localhost:(\d+)/)
    if (match) baseURL = `http://localhost:${match[1]}`
  })
  const url = await waitFor(() => baseURL, 'vite local URL')
  await waitFor(() => banner.includes('ready in'), 'vite ready')
  console.log(`folio dev server ready at ${url}`)
  return {
    url,
    stop: () => {
      server.kill()
      return new Promise((resolve) => {
        const sweep = spawn('npm', ['run', 'kill:dev'], { shell: true, cwd: FOLIO_DIR })
        sweep.on('exit', resolve)
      })
    },
  }
}

/** The mock model: one add_task tool call, then words. OpenAI-compatible. */
function startMockModel() {
  const seen = []
  const server = http.createServer((request, response) => {
    const chunks = []
    request.on('data', (chunk) => chunks.push(chunk))
    request.on('end', () => {
      if (!request.url.endsWith('/chat/completions')) {
        response.writeHead(404).end()
        return
      }
      const body = JSON.parse(Buffer.concat(chunks).toString())
      seen.push({ body, session: request.headers['x-opencode-session'] })
      const last = body.messages[body.messages.length - 1]
      const answer =
        last.role === 'tool'
          ? { choices: [{ message: { role: 'assistant', content: 'The task was added.' } }] }
          : {
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: null,
                    tool_calls: [
                      {
                        id: 'call_1',
                        type: 'function',
                        function: {
                          name: 'add_task',
                          arguments: JSON.stringify({ name: 'Agent errands', text: 'smoke task' }),
                        },
                      },
                    ],
                  },
                },
              ],
            }
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify(answer))
    })
  })
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      console.log(`mock model ready at http://127.0.0.1:${port}/v1`)
      resolve({ url: `http://127.0.0.1:${port}/v1`, seen, stop: () => server.close() })
    })
  })
}

/** Talk to the extension's MAIN script the way its relay does. */
async function pageCall(page, type, name, input) {
  return page.evaluate(
    ({ type, name, input }) =>
      new Promise((resolve, reject) => {
        const id = Math.floor(Math.random() * 1e9)
        const onMessage = (event) => {
          if (event.source !== window) return
          const data = event.data
          if (!data || data.source !== 'folio-agent-main' || data.id !== id) return
          window.removeEventListener('message', onMessage)
          if (data.error) reject(new Error(data.error))
          else resolve(data)
        }
        window.addEventListener('message', onMessage)
        window.postMessage({ source: 'folio-agent-relay', type, id, name, input }, '*')
        setTimeout(() => reject(new Error('the page did not answer')), 10000)
      }),
    { type, name, input },
  )
}

/** Playwright's absolute pointer mapping in this window is inset by the frame,
 *  so a click at "layout (x, y)" lands ~10px low. Probe once and correct, so a
 *  test can aim at an element's own box. */
async function pointerAt(page, x, y) {
  await page.evaluate(() => {
    window.__pointerProbe = null
    window.addEventListener(
      'pointermove',
      (event) => {
        window.__pointerProbe = { x: event.clientX, y: event.clientY }
      },
      { capture: true, once: true },
    )
  })
  await page.mouse.move(x, y)
  const seen = await page.evaluate(() => window.__pointerProbe)
  if (!seen) return
  const dx = x - seen.x
  const dy = y - seen.y
  if (dx !== 0 || dy !== 0) await page.mouse.move(x + dx, y + dy)
}

const folio = await startFolio()
const mock = await startMockModel()
let browser = null
try {
  browser = await chromium.launchPersistentContext(path.join(here, 'profile'), {
    headless: false,
    timezoneId: 'UTC',
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
    ],
  })

  // The extension's background worker names its id.
  const worker = await waitFor(
    () => browser.serviceWorkers().find((one) => one.url().startsWith('chrome-extension://')),
    'the extension to start',
  )
  const extensionId = new URL(worker.url()).host
  console.log(`extension loaded: ${extensionId}`)

  // The Folio tab: the demo vault, and the tools already registered.
  const page = browser.pages()[0] ?? (await browser.newPage())
  page.on('console', (message) => {
    if (message.text().includes('folio agent')) console.log(`  [page] ${message.text()}`)
  })
  await page.goto(folio.url)
  await page.getByRole('button', { name: 'Open the guided demo' }).click()
  await page.locator('.cm-content').waitFor()
  const tools = await pageCall(page, 'list')
  check('the extension sees all twelve tools', tools.tools.length === 12)
  // No browser flag is passed to the launch, so this run proves the surface is
  // reachable without one. This Chromium exposes the interface natively; a
  // browser that does not gets the extension's own shim (polyfill.js), which
  // the same wrapper reads — `native` reports which of the two answered.
  console.log('  interface:', JSON.stringify({ api: tools.api, native: tools.native }))
  check('the interface is reported, so a missing one is nameable', tools.api !== null)

  // The window host, for when Folio is not the active tab.
  await worker.evaluate(() => self.folioAgent.openWindow())
  const panel = await waitFor(
    () => browser.pages().find((one) => one.url().endsWith('/sidepanel.html')),
    'the panel window',
  )
  panel.on('console', (message) => console.log(`  [panel] ${message.text()}`))
  panel.on('pageerror', (error) => console.log(`  [panel error] ${error.message}`))
  await panel.locator('#setup').waitFor({ timeout: 5000 }).catch(async () => {
    console.log(
      '  panel dom:',
      await panel.evaluate(() => {
        const root = document.getElementById('root')
        const shadow = root?.shadowRoot
        return {
          root: Boolean(root),
          shadow: Boolean(shadow),
          setup: shadow ? Boolean(shadow.getElementById('setup')) : null,
          setupHidden: shadow?.getElementById('setup')?.hidden,
          chatHidden: shadow?.getElementById('chat')?.hidden,
        }
      }),
    )
    throw new Error('no setup form')
  })
  check('the action opens the panel window', panel.url().endsWith('/sidepanel.html'))
  check('first run asks for the key', await panel.locator('#key').isVisible())
  // The build names itself from the manifest it was loaded from.
  const version = await worker.evaluate(() => chrome.runtime.getManifest().version)
  check(
    'the window names the extension build',
    (await panel.title()) === `Folio Agent v${version}`,
  )
  check(
    'the setup screen names the extension build',
    (await panel.locator('#setup-version').textContent()) === `extension v${version}`,
  )
  check('first run shows no chat', !(await panel.locator('#chat').isVisible()))
  const prefill = await panel.evaluate(() => {
    const shadow = document.getElementById('root').shadowRoot
    return {
      base: shadow.getElementById('base-url').value,
      model: shadow.getElementById('model').value,
    }
  })
  check(
    'the endpoint and model arrive prefilled',
    prefill.base === 'https://opencode.ai/inference/go/openai/v1' &&
      prefill.model === 'deepseek-v4.1-flash',
  )
  await panel.fill('#key', 'test-key')
  await panel.fill('#base-url', mock.url)
  await panel.fill('#model', 'mock-model')
  await panel.locator('#setup button[type=submit]').click()
  await panel.locator('#chat').waitFor()
  check('saving the key opens the chat', await panel.locator('#composer').isVisible())
  // The form must be gone, not merely behind the chat: `hidden` has to win the
  // fight against the panel's own `display: flex`.
  check('saving the key hides the form', !(await panel.locator('#setup').isVisible()))

  // The chat: the mock model makes the agent add a task through Folio.
  await panel.fill('#prompt', 'add a smoke task')
  await panel.locator('#send').click()
  await panel.locator('#log').getByText('The task was added.').waitFor({ timeout: 20000 })
  check('the agent answers with words', true)
  check('the tool call is shown', (await panel.locator('#log .tool').count()) >= 1)
  check('the model saw the twelve tools', mock.seen[0]?.body?.tools?.length === 12)
  // OpenCode Go routes and caches per conversation: the id has to be stable
  // across the turns of one conversation, and absent nowhere.
  const sessions = new Set(mock.seen.map((one) => one.session))
  check('every model call carries one session id', sessions.size === 1 && !sessions.has(undefined))

  // Folio actually wrote the page, and the record names it.
  const read = (await pageCall(page, 'call', 'read_note', { name: 'Agent errands' })).result
  check('Folio holds the task line', read.text.includes('- [ ] smoke task'))
  await page.locator('footer').getByRole('button', { name: /^agent: 1/ }).waitFor()
  check('the record names the write', true)

  // The in-page floating panel: the toolbar click toggles it over Folio.
  await worker.evaluate(async () => {
    const tabs = await chrome.tabs.query({})
    const folio = tabs.find((one) => typeof one.url === 'string' && one.url.startsWith('http://localhost'))
    await self.folioAgent.togglePanel(folio)
  })
  await page.waitForFunction(() => Boolean(document.getElementById('folio-agent-host')?.shadowRoot))
  check('the toolbar click floats the panel inside the page', true)
  const floating = await page.evaluate(() => {
    const shadow = document.getElementById('folio-agent-host').shadowRoot
    return {
      chat: !shadow.getElementById('chat').hidden,
      composer: Boolean(shadow.getElementById('composer')),
      // Inside the app's DOM, above it, and neither side's styles leak.
      fixed: getComputedStyle(document.getElementById('folio-agent-host')).position,
      version: shadow.getElementById('version').textContent,
    }
  })
  check('the floating panel is chat-ready with the saved key', floating.chat === true)
  check('the floating panel sits over the app', floating.fixed === 'fixed')
  check('the floating titlebar names the build', floating.version === `v${version}`)

  // The transcript's bar is the panel's own, not the platform's grey slab. A
  // thumb's colours live in ::-webkit-scrollbar-thumb, which getComputedStyle
  // does not report, so the assertions are the lane it reserves and the rule
  // itself being installed in the shadow stylesheet.
  const bar = await page.evaluate(() => {
    const shadow = document.getElementById('folio-agent-host').shadowRoot
    const log = shadow.getElementById('log')
    const css = Array.from(shadow.querySelectorAll('style'), (one) => one.textContent).join('')
    return {
      gutter: getComputedStyle(log).scrollbarGutter,
      styled: css.includes('#log::-webkit-scrollbar-thumb') && css.includes('background-clip: content-box'),
    }
  })
  check('the transcript reserves its scrollbar lane', bar.gutter === 'stable')
  check('the scrollbar is drawn in the panel own palette', bar.styled === true)

  // Dragging the titlebar and resizing by the grip are the point of a floating
  // window, so both are exercised with real pointer input.
  const before = await page.evaluate(() => {
    const host = document.getElementById('folio-agent-host')
    const box = host.getBoundingClientRect()
    return { x: box.x, y: box.y, width: box.width, height: box.height, right: box.right, bottom: box.bottom }
  })
  await pointerAt(page, before.x + 60, before.y + 14)
  await page.mouse.down()
  await page.mouse.move(before.x + 60 - 120, before.y + 14 - 80, { steps: 6 })
  await page.mouse.up()
  const dragged = await page.evaluate(() => {
    const host = document.getElementById('folio-agent-host')
    const box = host.getBoundingClientRect()
    return { right: box.right, bottom: box.bottom }
  })
  check(
    'the titlebar drags the panel',
    Math.abs(dragged.right - (before.right - 120)) < 4 &&
      Math.abs(dragged.bottom - (before.bottom - 80)) < 4,
  )
  // Folding keeps the titlebar and nothing behind it: the panel is exactly as
  // tall as its bar, so no sliver of the body shows under it.
  const collapseBox = await page.evaluate(() => {
    const button = document
      .getElementById('folio-agent-host')
      .shadowRoot.querySelector('[data-collapse]')
      .getBoundingClientRect()
    return { x: button.x + button.width / 2, y: button.y + button.height / 2 }
  })
  await pointerAt(page, collapseBox.x, collapseBox.y)
  await page.mouse.down()
  await page.mouse.up()
  const folded = await page.evaluate(() => {
    const host = document.getElementById('folio-agent-host')
    return {
      host: host.getBoundingClientRect().height,
      bar: host.shadowRoot.querySelector('.titlebar').offsetHeight,
      body: getComputedStyle(host.shadowRoot.getElementById('chat')).display,
    }
  })
  check(
    'folding leaves just the titlebar',
    Math.abs(folded.host - folded.bar) < 1 && folded.body === 'none',
  )

  // Moving a folded panel must not unfold it: the expanded minimum is the
  // unfolded box's, and running the bar's height through it springs the panel
  // open under a pointer that only meant to move it. Drag it down, so the bar
  // stays on screen for the click that unfolds it.
  const foldedBar = await page.evaluate(() => {
    const box = document.getElementById('folio-agent-host').getBoundingClientRect()
    return { x: box.x + 40, y: box.y + 12, right: box.right, bottom: box.bottom }
  })
  await pointerAt(page, foldedBar.x, foldedBar.y)
  await page.mouse.down()
  await page.mouse.move(foldedBar.x + 40, foldedBar.y + 70, { steps: 6 })
  await page.mouse.up()
  const movedFolded = await page.evaluate(() => {
    const host = document.getElementById('folio-agent-host')
    const box = host.getBoundingClientRect()
    return {
      height: box.height,
      right: box.right,
      bottom: box.bottom,
      body: getComputedStyle(host.shadowRoot.getElementById('chat')).display,
    }
  })
  check(
    'a folded panel moves without unfolding',
    Math.abs(movedFolded.height - folded.bar) < 1 &&
      movedFolded.body === 'none' &&
      Math.abs(movedFolded.right - (foldedBar.right + 40)) < 4 &&
      Math.abs(movedFolded.bottom - (foldedBar.bottom + 70)) < 4,
  )

  // Unfolding returns the height the panel had, not the bar's.
  const unfoldBox = await page.evaluate(() => {
    const button = document
      .getElementById('folio-agent-host')
      .shadowRoot.querySelector('[data-collapse]')
      .getBoundingClientRect()
    return { x: button.x + button.width / 2, y: button.y + button.height / 2 }
  })
  await pointerAt(page, unfoldBox.x, unfoldBox.y)
  await page.mouse.down()
  await page.mouse.up()
  const unfolded = await page.evaluate(
    () => document.getElementById('folio-agent-host').getBoundingClientRect().height,
  )
  check('unfolding restores the height it had', Math.abs(unfolded - before.height) < 1)


  // Aim at the grip's own box, measured now: the panel is dragged before this,
  // and a stale corner would land beside the grip rather than on it.
  const gripAt = await page.evaluate(() => {
    const grip = document
      .getElementById('folio-agent-host')
      .shadowRoot.querySelector('[data-grip]')
      .getBoundingClientRect()
    return { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 }
  })
  await pointerAt(page, gripAt.x, gripAt.y)
  await page.mouse.down()
  await page.mouse.move(gripAt.x + 60, gripAt.y + 40, { steps: 6 })
  await page.mouse.up()
  const resized = await page.evaluate(() => {
    const box = document.getElementById('folio-agent-host').getBoundingClientRect()
    return { width: box.width, height: box.height }
  })
  check(
    'the grip resizes the panel',
    Math.abs(resized.width - (before.width + 60)) < 4 &&
      Math.abs(resized.height - (before.height + 40)) < 4,
  )

  // A tool call from the floating panel writes through Folio like any other.
  await page.evaluate(() => {
    const shadow = document.getElementById('folio-agent-host').shadowRoot
    shadow.getElementById('prompt').value = 'add another smoke task'
    shadow.getElementById('composer').requestSubmit()
  })
  // The stored transcript already ends in "The task was added.", so the wait
  // is for this turn's own evidence: a tool row it did not have at mount.
  await page.waitForFunction(
    () => {
      const shadow = document.getElementById('folio-agent-host').shadowRoot
      return shadow.getElementById('log').querySelectorAll('.tool').length >= 1
    },
    undefined,
    { timeout: 20000 },
  )
  check('the floating panel runs the tool loop', true)
  const second = await pageCall(page, 'call', 'read_note', { name: 'Agent errands' })
  check(
    "the floating panel's write landed in Folio",
    second.result.text.split('- [ ] smoke task').length === 3,
  )

  // Toggling again takes it away.
  await worker.evaluate(async () => {
    const tabs = await chrome.tabs.query({})
    const folio = tabs.find((one) => typeof one.url === 'string' && one.url.startsWith('http://localhost'))
    await self.folioAgent.togglePanel(folio)
  })
  await page.waitForFunction(() => !document.getElementById('folio-agent-host'))
  check('toggling again closes the floating panel', true)

  // The key is kept: closing the panel and opening it again lands in the chat,
  // with no form to fill.
  await panel.close()
  await worker.evaluate(() => self.folioAgent.openWindow())
  const reopened = await waitFor(
    () => browser.pages().find((one) => one.url().endsWith('/sidepanel.html')),
    'the reopened panel',
  )
  await reopened.locator('#chat').waitFor()
  check('reopening the panel does not ask for the key again', await reopened.locator('#composer').isVisible())

  // Editing the endpoint or the model alone must not cost the key.
  await reopened.locator('#edit-settings').click()
  await reopened.locator('#setup').waitFor()
  check('the settings form says a key is saved', await reopened.locator('#key-note').isVisible())
  await reopened.locator('#setup button[type=submit]').click()
  await reopened.locator('#chat').waitFor()
  check('saving with a blank key keeps it, and lands back in the chat', true)

  // The conversation survives a panel reload.
  await reopened.reload()
  await reopened.locator('#chat').waitFor()
  check('the conversation persists', (await reopened.locator('#log .msg').count()) >= 2)
  await reopened.close()

  // Clearing empties the transcript, so this runs last: the panel's box must not
  // resize under it. This needs the floating host, which is where the symptom
  // showed, so the panel is reopened for it.
  await worker.evaluate(async () => {
    const tabs = await chrome.tabs.query({})
    const folio = tabs.find((one) => typeof one.url === 'string' && one.url.startsWith('http://localhost'))
    await self.folioAgent.togglePanel(folio)
  })
  await page.waitForFunction(() => Boolean(document.getElementById('folio-agent-host')?.shadowRoot))
  // Clearing the transcript must not resize the panel: the host's box is what
  // the user sees, and the wrapper has to fill it whatever the content is.
  const clearSized = await page.evaluate(() => {
    const host = document.getElementById('folio-agent-host')
    const before = host.getBoundingClientRect().width
    const wrap = host.shadowRoot.querySelector('.wrap').getBoundingClientRect().width
    host.shadowRoot.getElementById('clear').click()
    const after = host.getBoundingClientRect().width
    return { before, after, wrap }
  })
  check('clearing the transcript leaves the width alone', Math.abs(clearSized.after - clearSized.before) < 1)
  check('the panel fills its own frame', Math.abs(clearSized.wrap - clearSized.before) < 1)

  await worker.evaluate(async () => {
    const tabs = await chrome.tabs.query({})
    const folio = tabs.find((one) => typeof one.url === 'string' && one.url.startsWith('http://localhost'))
    await self.folioAgent.togglePanel(folio)
  })

  // A page that was loaded before the extension has no relay in it: same URL,
  // nothing listening. The click must say so and open nothing — a panel that
  // can only print "not listening" is the symptom this replaces — and the page
  // load itself has to take the warning back down.
  const scratch = await browser.newPage()
  await scratch.goto('about:blank')
  const warned = await worker.evaluate(async (folioUrl) => {
    const tabs = await chrome.tabs.query({})
    const blank = tabs.filter((one) => one.url === 'about:blank').at(-1)
    // The URL claims Folio; the tab is a document no content script joined.
    await self.folioAgent.togglePanel({ id: blank.id, url: folioUrl })
    const after = await chrome.tabs.query({})
    return {
      badge: await chrome.action.getBadgeText({}),
      title: await chrome.action.getTitle({}),
      panels: after.filter((one) => (one.url ?? '').endsWith('/sidepanel.html')).length,
    }
  }, `${folio.url}/`)
  console.log('  warning state:', JSON.stringify(warned))
  check('a page without the relay warns instead of opening a panel', warned.badge === '!' && warned.panels === 0)
  check('the warning names the reload', warned.title.includes('reload Folio'))

  await page.reload()
  await page.waitForLoadState('load')
  await waitFor(
    async () => (await worker.evaluate(() => chrome.action.getBadgeText({}))) === '',
    'the warning to clear on the page load',
  )
  check('loading the page clears the warning', true)

  // And the click works again, in the page, with no window.
  await worker.evaluate(async () => {
    const tabs = await chrome.tabs.query({})
    const folio = tabs.find((one) => typeof one.url === 'string' && one.url.startsWith('http://localhost'))
    await self.folioAgent.togglePanel(folio)
  })
  await page.waitForFunction(() => Boolean(document.getElementById('folio-agent-host')?.shadowRoot))
  check('after the reload the click floats the panel again', true)
  await scratch.close()
} catch (error) {
  failures.push(String(error))
  console.error('ERROR', error)
} finally {
  if (browser) await browser.close()
  rmSync(path.join(here, 'profile'), { recursive: true, force: true })
  mock.stop()
  await folio.stop()
}

console.log(failures.length === 0 ? '\nSMOKE PASSED' : `\n${failures.length} FAILURE(S)`)
process.exit(failures.length === 0 ? 0 : 1)
