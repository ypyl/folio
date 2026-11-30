// Two jobs: open the panel where the user is, and make the model call.
//
// The panel opens inside the Folio page when that is the active tab (a floating
// window over the app), and in a window of its own when the user is on another
// tab — a side panel would have nowhere to render in an installed PWA window,
// and this keeps one code path for both.
//
// A panel only opens where Folio can answer it. Both hosts talk to the page's
// relay, so a tab that predates the extension — same URL, no content script —
// would only ever produce a panel saying "not listening". There the toolbar
// shows a warning naming the reload that fixes it and nothing opens.
//
// The model call lives here rather than in the panel because a content script's
// fetch inherits the page's origin: the endpoint would have to send CORS
// headers for ypyl.github.io. The service worker fetches as the extension,
// under the manifest's host permissions, so no page rule can redirect or block
// it.

let panelWindowId = null
// Whether the toolbar is wearing the reload warning, so a page load can take it
// down again without writing to every navigation.
let warning = false

const FOLIO_URL = /^(?:https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/|https:\/\/[^/]+\/)/
const ACTION_TITLE = 'Folio Agent'
const RELOAD_WARNING = 'Folio Agent — reload Folio (F5) so the agent can join it'

async function openWindow() {
  if (panelWindowId !== null) {
    try {
      await chrome.windows.update(panelWindowId, { focused: true })
      return
    } catch {
      panelWindowId = null
    }
  }
  const created = await chrome.windows.create({
    url: chrome.runtime.getURL('sidepanel.html'),
    type: 'popup',
    width: 460,
    height: 760,
  })
  panelWindowId = created.id ?? null
}

/** No panel opens where Folio cannot answer, so the toolbar carries the warning
 *  instead: a badge that stays until a Folio page answers again, and a title
 *  that says what the reload buys. */
async function warn() {
  warning = true
  await chrome.action.setBadgeBackgroundColor({ color: '#b04a20' })
  await chrome.action.setBadgeText({ text: '!' })
  await chrome.action.setTitle({ title: RELOAD_WARNING })
}

async function clearWarning() {
  if (!warning) return
  warning = false
  await chrome.action.setBadgeText({ text: '' })
  await chrome.action.setTitle({ title: ACTION_TITLE })
}

/** The Folio tab the window host would use, and only if its page answers: the
 *  candidate list is the same one panel-window.js keeps, and the probe is the
 *  one message every joined page replies to. A stale page is skipped rather
 *  than opened, so a second Folio window that was reloaded still serves. */
async function liveFolioTab() {
  const tabs = await chrome.tabs.query({})
  const candidates = tabs.filter((one) => typeof one.url === 'string' && FOLIO_URL.test(one.url))
  candidates.sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))
  for (const tab of candidates) {
    try {
      await chrome.tabs.sendMessage(tab.id, { cmd: 'list-tools' })
      return tab
    } catch {
      // No relay in this document: keep looking, then warn if none answered.
    }
  }
  return null
}

async function togglePanel(tab) {
  if (tab?.id !== undefined && typeof tab.url === 'string' && FOLIO_URL.test(tab.url)) {
    try {
      await chrome.tabs.sendMessage(tab.id, { cmd: 'toggle-panel' })
      await clearWarning()
      return
    } catch {
      await warn()
      return
    }
  }
  // Not on Folio: the window host lives off the Folio tab, so it opens only when
  // that tab can be spoken to.
  if (!(await liveFolioTab())) {
    await warn()
    return
  }
  await clearWarning()
  await openWindow()
}

chrome.action.onClicked.addListener((tab) => {
  void togglePanel(tab)
})

// The warning is about a page the extension could not reach, and only the page
// answering ends it: a load that still has no relay leaves the badge up, so a
// load finishing beside the click cannot wipe the warning it never addressed.
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (change.status !== 'complete' || !warning) return
  if (typeof tab?.url !== 'string' || !FOLIO_URL.test(tab.url)) return
  void (async () => {
    try {
      await chrome.tabs.sendMessage(tabId, { cmd: 'list-tools' })
      await clearWarning()
    } catch {
      // Still no relay in that document: the warning is still true.
    }
  })()
})

chrome.windows.onRemoved.addListener((id) => {
  if (id === panelWindowId) panelWindowId = null
})

/** The model call: one OpenAI-compatible request, the tools declared, the
 *  conversation passed through. Nothing is logged and nothing is stored here. */
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.cmd !== 'complete') return
  const { settings, system, messages, tools, session } = message
  fetch(`${settings.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${settings.apiKey}`,
      // OpenCode Go asks for a stable per-conversation id so it can route and
      // cache; other endpoints ignore an unknown header. The user agent cannot
      // be set here (browsers forbid it), so the session id is the honest part.
      ...(session ? { 'x-opencode-session': session } : {}),
    },
    body: JSON.stringify({
      model: settings.model,
      messages: [{ role: 'system', content: system }, ...messages],
      tools,
      tool_choice: 'auto',
    }),
  })
    .then(async (response) => {
      if (!response.ok) {
        const body = (await response.text()).slice(0, 300)
        sendResponse({ error: `the endpoint answered ${response.status}: ${body}` })
        return
      }
      const data = await response.json()
      const answer = data.choices?.[0]?.message
      sendResponse(answer ? { message: answer } : { error: 'the endpoint answered no message' })
    })
    .catch((error) => sendResponse({ error: error?.message ?? String(error) }))
  return true
})

// The smoke test drives the open and toggle paths: a toolbar click cannot be
// clicked from a test.
self.folioAgent = { openWindow, togglePanel }
