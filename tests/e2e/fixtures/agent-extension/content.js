// The e2e's stand-in browser agent (agent-consumer spec). It runs in the page's
// own JS world at document_start, so it wraps registerTool before Folio
// registers its surface and keeps a reference to every registered tool — the
// way ADR-0036 states an installed extension always could, and the way the
// browser pipes calls to an agent. The interface has lived in two places
// (navigator on preview builds, document in the origin trial), so both are
// wrapped defensively, and a tool retires when its controller's signal fires.
;(() => {
  const tools = new Map()

  const wrap = (holder) => {
    if (!holder || typeof holder.registerTool !== 'function') return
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

  wrap(navigator.modelContext)
  wrap(document.modelContext)

  window.__agentExt = {
    names: () => Array.from(tools.keys()),
    call: (name, input) => {
      const tool = tools.get(name)
      if (!tool) return { ok: false, error: 'no-tool', message: `no tool named ${name}` }
      return tool.execute(input)
    },
  }
})()
