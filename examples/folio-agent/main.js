// The MAIN-world half of the bridge: it stands where a browser agent stands.
// It runs in the page's own JS world at document_start, so it wraps
// registerTool before Folio registers its tool surface and keeps a reference
// to every live tool — the way ADR-0036 states an installed extension always
// could, and the way the browser pipes calls to an agent. A tool retires when
// its controller's signal fires, so the map holds exactly the live surface.
//
// The interface has lived in two places (navigator on preview builds, document
// in the origin trial), so both are wrapped defensively.
;(() => {
  // One wrapper per page: a double injection would stack two maps.
  if (window.__folioAgentMain) return
  window.__folioAgentMain = true
  const tools = new Map()

  // Which place the interface was found in, or null where the browser
  // exposes none: the panel tells the two failures apart by this. The polyfill
  // defines `document.modelContext` only where the browser has none, so the
  // report also says which of the two the page is talking to: `native` or
  // `shim`. `registerTool` on the Document prototype is the tell — the shim is
  // an own property.
  const isShim = () => !Object.getOwnPropertyDescriptor(Document.prototype, 'modelContext')
  let api = null

  // polyfill.js ran first (the manifest lists it before this file): where the
  // browser ships no model-context interface, the shim defines
  // document.modelContext so a page can still register. A browser with the
  // real interface is untouched by the polyfill, and this wrapper reads
  // whichever one exists.
  const wrap = (holder, where) => {
    if (!holder || typeof holder.registerTool !== 'function') return
    api = where
    const original = holder.registerTool.bind(holder)
    holder.registerTool = (tool, options) => {
      tools.set(tool.name, tool)
      if (options && options.signal) {
        options.signal.addEventListener('abort', () => tools.delete(tool.name))
      }
      try {
        return original(tool, options)
      } catch {
        // A registration the browser refuses must not break the wrapper.
      }
    }
  }

  wrap(navigator.modelContext, 'navigator')
  wrap(document.modelContext, 'document')

  // The relay protocol: the ISOLATED-world script posts {source, type, id},
  // this script answers with the same id. Plain window messages, because a
  // MAIN-world script cannot call chrome.* and the page cannot see the
  // extension's isolated world.
  const reply = (id, payload) =>
    window.postMessage({ source: 'folio-agent-main', id, ...payload }, '*')

  window.addEventListener('message', (event) => {
    if (event.source !== window) return
    const data = event.data
    // Both bridges speak this protocol: the window host numbers its calls, the
    // floating panel uses strings, and each ignores the other's replies.
    if (!data || data.source !== 'folio-agent-relay') return
    if (typeof data.id !== 'number' && typeof data.id !== 'string') return
    if (data.type === 'list') {
      reply(data.id, {
        api,
        native: api === null ? null : !isShim(),
        tools: Array.from(tools.entries()).map(([name, tool]) => ({
          name,
          description: tool.description,
          parameters: tool.inputSchema,
        })),
      })
    } else if (data.type === 'call') {
      const tool = tools.get(data.name)
      if (!tool) {
        reply(data.id, { error: `no tool named ${data.name}` })
        return
      }
      Promise.resolve(tool.execute(data.input)).then(
        (result) => reply(data.id, { result }),
        (error) => reply(data.id, { error: String(error) }),
      )
    }
  })
})()
