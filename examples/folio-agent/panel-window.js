// The standalone host: the same panel in a window of its own, for when Folio is
// not the active tab. Its tools go through the tab's relay, which is what the
// in-page host does directly.

// The window's own titlebar carries the build, since the panel's titlebar — the
// one that shows it in the floating host — is hidden here.
document.title = `Folio Agent v${chrome.runtime.getManifest().version}`

const FOLIO_URL = /^(?:https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/|https:\/\/[^/]+\/)/

const RELOAD_HINT =
  'Folio is not listening yet. Reload the Folio window once (Ctrl+R) so the extension can join it, then ask again.'

async function folioTab() {
  const tabs = await chrome.tabs.query({})
  const candidates = tabs.filter((one) => typeof one.url === 'string' && FOLIO_URL.test(one.url))
  if (candidates.length === 0) {
    throw new Error('No Folio window is open. Open your Folio, then click the toolbar icon there.')
  }
  candidates.sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))
  return candidates[0]
}

async function ask(message) {
  const tab = await folioTab()
  try {
    return await chrome.tabs.sendMessage(tab.id, message)
  } catch {
    throw new Error(RELOAD_HINT)
  }
}

const tools = {
  list: async () => {
    try {
      return await ask({ cmd: 'list-tools' })
    } catch (error) {
      // The panel reads {api: null} as "no interface", and this as "no page":
      // one shape, two honest messages.
      return { api: undefined, tools: [], error: error.message }
    }
  },
  call: async (name, input) => {
    try {
      const answer = await ask({ cmd: 'call-tool', name, input })
      if (!answer || answer.error) return { ok: false, error: answer?.error ?? RELOAD_HINT }
      return answer.result
    } catch (error) {
      return { ok: false, error: error.message }
    }
  },
}

const root = document.getElementById('root')
import(chrome.runtime.getURL('panel.js')).then(async (module) => {
  await module.mountPanel(root, { tools, floating: false })
})
