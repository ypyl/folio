// The ISOLATED-world half of the bridge. This script can talk to the
// extension (chrome.runtime) but not to the page's JS world; main.js can see
// the page's registered tools but not the extension. The two halves meet in
// plain window messages with matching ids.
;(() => {
  let nextId = 1
  const pending = new Map()

  const post = (type, name, input) =>
    new Promise((resolve) => {
      const id = nextId++
      pending.set(id, resolve)
      window.postMessage({ source: 'folio-agent-relay', type, id, name, input }, '*')
      // A tool that never answers must not hang the conversation.
      setTimeout(() => {
        if (pending.delete(id)) resolve({ error: 'the page did not answer in time' })
      }, 15000)
    })

  window.addEventListener('message', (event) => {
    if (event.source !== window) return
    const data = event.data
    if (!data || data.source !== 'folio-agent-main' || typeof data.id !== 'number') return
    const resolve = pending.get(data.id)
    if (!resolve) return
    pending.delete(data.id)
    resolve(data)
  })

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message.cmd !== 'string') return
    if (message.cmd === 'list-tools') {
      post('list').then(sendResponse)
      return true
    }
    if (message.cmd === 'call-tool') {
      post('call', message.name, message.input).then(sendResponse)
      return true
    }
  })
})()
