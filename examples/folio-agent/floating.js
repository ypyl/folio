// The in-page host: a floating window drawn over Folio, in a shadow root so
// neither side's styles reach the other. The DOM belongs to the page (the user
// sees it inside the app), but every pixel is the extension's: Folio knows
// nothing about this panel, and the panel knows nothing about Folio beyond the
// tools it registers.
//
// The tools are reached through window messages to main.js, the same bridge
// relay.js uses for the standalone window. Ids here are strings, so the two
// bridges cannot answer each other's calls.

const PANEL_KEY = 'folio-agent-panel'
const DEFAULT_BOX = { width: 420, height: 560, right: 24, bottom: 76 }

let host = null

const send = (type, name, input) =>
  new Promise((resolve) => {
    const id = `float-${Math.random().toString(36).slice(2)}`
    const onMessage = (event) => {
      if (event.source !== window) return
      const data = event.data
      if (!data || data.source !== 'folio-agent-main' || data.id !== id) return
      window.removeEventListener('message', onMessage)
      resolve(data.error ? { ok: false, error: data.error } : data)
    }
    window.addEventListener('message', onMessage)
    window.postMessage({ source: 'folio-agent-relay', type, id, name, input }, '*')
    setTimeout(() => {
      window.removeEventListener('message', onMessage)
      resolve({ ok: false, error: 'the page did not answer in time' })
    }, 15000)
  })

const tools = {
  list: async () => {
    const answer = await send('list')
    if (answer.ok === false) return { error: answer.error }
    return answer
  },
  call: async (name, input) => {
    const answer = await send('call', name, input)
    // The bridge answers with {result} or {error}; the panel reads either.
    return 'result' in answer ? answer.result : { ok: false, error: answer.error }
  },
}

async function savedBox() {
  const store = await chrome.storage.local.get([PANEL_KEY])
  return { ...DEFAULT_BOX, ...(store[PANEL_KEY] ?? {}) }
}

function clampBox(box) {
  const max = 900
  return {
    width: Math.max(300, Math.min(box.width, Math.min(max, window.innerWidth - 16))),
    height: Math.max(240, Math.min(box.height, Math.min(max, window.innerHeight - 16))),
    right: Math.max(8, box.right),
    bottom: Math.max(8, box.bottom),
  }
}

async function place(box) {
  const next = clampBox(box)
  host.style.width = `${next.width}px`
  host.style.height = `${next.height}px`
  host.style.right = `${next.right}px`
  host.style.bottom = `${next.bottom}px`
  await chrome.storage.local.set({ [PANEL_KEY]: next })
}

async function ensureHost() {
  if (host?.isConnected) return host
  host = document.createElement('div')
  host.id = 'folio-agent-host'
  host.style.cssText = [
    'position: fixed',
    'z-index: 2147483000',
    'display: flex',
    'box-shadow: 0 10px 40px rgba(20, 20, 19, 0.35)',
    'border-radius: 10px',
    'overflow: hidden',
    'resize: none',
  ].join(';')
  const box = await savedBox()
  document.documentElement.appendChild(host)

  // The shadow root holds the panel; the wrapper inside it is what the drag and
  // resize handlers measure.
  await import(chrome.runtime.getURL('panel.js')).then((module) =>
    module.mountPanel(host, { tools, floating: true }),
  )
  await place(box)
  wireDrag()
  return host
}

/** Drag by the titlebar, resize by the corner grip, both clamped to the viewport
 *  and remembered, so the panel sits where the user left it next time. */
function wireDrag() {
  const shadow = host.shadowRoot
  const bar = shadow.querySelector('[data-drag]')
  const grip = shadow.querySelector('[data-grip]')
  if (!bar || !grip) return

  const startBox = () => ({
    width: host.offsetWidth,
    height: host.offsetHeight,
    right: window.innerWidth - host.getBoundingClientRect().right,
    bottom: window.innerHeight - host.getBoundingClientRect().bottom,
  })

  const style = (box) => {
    const next = clampBox(box)
    host.style.width = `${next.width}px`
    host.style.height = `${next.height}px`
    host.style.right = `${next.right}px`
    host.style.bottom = `${next.bottom}px`
    return next
  }

  // One gesture: read the box once at pointerdown, apply deltas from that fixed
  // origin, and persist when the pointer lifts — not on every move.
  const track = (event, apply) => {
    const box = startBox()
    const startX = event.clientX
    const startY = event.clientY
    let latest = box
    const move = (moveEvent) => {
      latest = style(apply(moveEvent.clientX - startX, moveEvent.clientY - startY, box))
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      void chrome.storage.local.set({ [PANEL_KEY]: latest })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  bar.addEventListener('pointerdown', (event) => {
    if (event.target.closest('button')) return
    event.preventDefault()
    track(event, (dx, dy, box) => ({
      ...box,
      right: box.right - dx,
      bottom: box.bottom - dy,
    }))
  })

  grip.addEventListener('pointerdown', (event) => {
    event.preventDefault()
    track(event, (dx, dy, box) => ({
      ...box,
      width: box.width + dx,
      height: box.height + dy,
    }))
  })

  shadow.querySelector('[data-close]').addEventListener('click', () => {
    host.remove()
    host = null
  })

  shadow.querySelector('[data-collapse]').addEventListener('click', () => {
    const collapsed = host.style.height === '44px'
    host.style.height = collapsed ? `${clampBox(startBox()).height}px` : '44px'
    shadow.querySelector('.grip').style.display = collapsed ? '' : 'none'
  })
}

chrome.runtime.onMessage.addListener((message) => {
  if (message?.cmd !== 'toggle-panel') return
  void (async () => {
    if (host?.isConnected) {
      host.remove()
      host = null
      return
    }
    const element = await ensureHost()
    element.scrollIntoView({ block: 'nearest' })
    element.shadowRoot.getElementById('prompt')?.focus()
  })().catch((error) => console.error('folio agent: the panel failed to open', error))
})
