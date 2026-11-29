// Two jobs: open the panel where the user is, and make the model call.
//
// The panel opens inside the Folio page when that is the active tab (a floating
// window over the app), and in a window of its own otherwise — a side panel
// would have nowhere to render in an installed PWA window, and this keeps one
// code path for both.
//
// The model call lives here rather than in the panel because a content script's
// fetch inherits the page's origin: the endpoint would have to send CORS
// headers for ypyl.github.io. The service worker fetches as the extension,
// under the manifest's host permissions, so no page rule can redirect or block
// it.

let panelWindowId = null

const FOLIO_URL = /^(?:https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/|https:\/\/[^/]+\/)/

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

async function togglePanel(tab) {
  if (tab?.id !== undefined && typeof tab.url === 'string' && FOLIO_URL.test(tab.url)) {
    try {
      await chrome.tabs.sendMessage(tab.id, { cmd: 'toggle-panel' })
      return
    } catch {
      // The content script is not in this document yet: fall through to the
      // window, which explains why the page side is missing.
    }
  }
  await openWindow()
}

chrome.action.onClicked.addListener((tab) => {
  void togglePanel(tab)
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
