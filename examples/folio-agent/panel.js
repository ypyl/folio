// The agent's one UI, mounted in two hosts: a window of its own (host-window)
// and a floating overlay inside the Folio page (floating.js). Both render
// through a shadow root, so the panel's styles and Folio's cannot reach each
// other, and both read the same settings and conversation from
// chrome.storage.local — the key and the transcript belong to the browser,
// not to a host.
//
// The panel never touches the page's DOM: tools arrive through an adapter the
// host supplies, and the model is called through the service worker, so no
// page rule can redirect either.

const SETTINGS_KEY = 'folio-agent-settings'
const CHAT_KEY = 'folio-agent-conversation'
// OpenCode Go routes and caches per conversation, and asks for a stable session
// id in `x-opencode-session`; a cleared conversation starts a new one.
const SESSION_KEY = 'folio-agent-session'
// OpenCode Go is the default: its base URL differs from pay-as-you-go, and the
// model id is the console's own spelling. Both are prefilled, so the only thing
// a first run has to supply is the key. Another provider is a base URL away.
const DEFAULT_BASE_URL = 'https://opencode.ai/inference/go/openai/v1'
const DEFAULT_MODEL = 'deepseek-v4.1-flash'
const MAX_STEPS = 12

const SYSTEM_PROMPT = [
  'You are a personal assistant working inside Folio, a local-first Markdown notes app.',
  'You act on the user behalf through Folio tools; never guess at files.',
  'When the user says this page, the current page, or asks to summarise or edit what they are looking at, call current_page first: it names the page they have open, and its name is what read_note takes. Never assume it is today.',
  'Conventions the tools enforce, so you never have to:',
  '- A page name that is a calendar date (YYYY-MM-DD) is that day journal page.',
  '- References are #word or #[[Page]]; you rarely need to write them.',
  '- Tasks are list items; add_task adds one, tick_task toggles its checkbox.',
  '- edit_note replaces an exact string that must occur once; read the page first.',
  '- A write reports counts, never the page text; read_note to see the result.',
  'Prefer the smallest tool call that does the job. Nothing here can delete or rename.',
  'Be terse: short answers, no filler.',
].join('\n')

const CSS = `
/* all: initial leaves the host display: inline, and an inline box ignores the
   width the host sets, so the shadow content decided the panel's width: a
   cleared transcript made the panel narrower under its own frame. The host is a
   block again, and the wrapper fills whatever size the host is given. */
:host { all: initial; display: block; }
* { box-sizing: border-box; }
/* The panel shows one of two views through the hidden attribute, and both are
   authored display: flex. Without this rule an author display beats the UA
   sheet's [hidden] rule, and the form keeps sitting over the chat. No backticks
   in this comment: the stylesheet is a template literal. */
[hidden] { display: none !important; }
.wrap {
  --bg: #1d1c1a; --panel: #262523; --text: #e9e5dd; --muted: #9a948b;
  --line: #3a3835; --accent: #c2703d; --accent-soft: rgba(194, 112, 61, 0.14);
  --ok: #7d9a68; --err: #c25b4e;
  display: flex; flex-direction: column;
  width: 100%; height: 100%;
  min-width: 0; min-height: 0;
  background: var(--bg); color: var(--text);
  font: 14px/1.45 system-ui, sans-serif;
}
.wrap.win .titlebar { display: none; }
/* Folded, the panel is its titlebar and nothing else. Hiding the body rather
   than letting the box clip it is what keeps a sliver of the form or the
   transcript from showing under the bar, and the bar drops its border so the
   panel edge is the only line left. */
.wrap.collapsed #setup,
.wrap.collapsed #chat { display: none; }
.wrap.collapsed .titlebar { border-bottom: 0; }
.titlebar {
  display: flex; align-items: center; gap: 6px; padding: 6px 8px;
  background: var(--panel); border-bottom: 1px solid var(--line);
  cursor: grab; user-select: none; font-size: 12px; color: var(--muted);
}
.titlebar:active { cursor: grabbing; }
.titlebar .name { flex: 1; letter-spacing: 0.04em; text-transform: uppercase; font-size: 11px; }
.titlebar .version { font-size: 11px; color: var(--muted); margin-right: 4px; }
.titlebar button {
  border: 0; background: none; color: var(--muted); font: inherit;
  cursor: pointer; padding: 0 4px; line-height: 1;
}
.titlebar button:hover { color: var(--text); }
.titlebar .glyph {
  display: block;
  width: 12px;
  height: 12px;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  fill: none;
}
code { font-size: 12px; color: var(--muted); }

#setup { margin: auto; width: min(340px, calc(100% - 32px)); display: flex; flex-direction: column; gap: 4px; }
#setup h1 { margin: 0 0 4px; font-size: 20px; letter-spacing: 0.02em; }
#setup .lead { margin: 0 0 12px; color: var(--muted); font-size: 12.5px; }
#setup label { margin-top: 10px; font-size: 12px; color: var(--muted); }
#setup input {
  padding: 8px 10px; border: 1px solid var(--line); border-radius: 6px;
  background: var(--panel); color: var(--text); font: inherit; width: 100%;
}
#setup input:focus { outline: none; border-color: var(--accent); }
#setup button[type='submit'] {
  margin-top: 16px; padding: 9px 12px; border: 0; border-radius: 6px;
  background: var(--accent); color: #fff; font: inherit; font-weight: 600; cursor: pointer;
}
#setup button[type='submit']:hover { filter: brightness(1.08); }
.error { color: var(--err); font-size: 12.5px; }
.hint { margin: 4px 0 0; color: var(--muted); font-size: 11.5px; }

#chat { display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; }
#chat header {
  display: flex; align-items: center; gap: 8px; padding: 8px 12px;
  border-bottom: 1px solid var(--line); background: var(--panel);
}
.endpoint { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11.5px; color: var(--muted); }
#chat header button {
  padding: 3px 8px; border: 1px solid var(--line); border-radius: 5px;
  background: none; color: var(--muted); font: inherit; font-size: 12px; cursor: pointer;
}
#chat header button:hover { color: var(--text); border-color: var(--muted); }
#log { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 10px; }

/* The panel's scrollbar, in the app's own recipe (Folio DESIGN.md, scroll
   regions): the platform's lane width, a transparent track, and a pill inset
   four pixels so it reads as a thumb rather than a slab. Colours are the
   panel's own, so the bar belongs to the surface it scrolls. */
#log,
#setup {
  scrollbar-gutter: stable;
}
#log::-webkit-scrollbar,
#setup::-webkit-scrollbar {
  background: transparent;
}
#log::-webkit-scrollbar-track,
#setup::-webkit-scrollbar-track {
  background: transparent;
}
#log::-webkit-scrollbar-thumb,
#setup::-webkit-scrollbar-thumb {
  background-color: #4a4741;
  border: 4px solid transparent; /* inset the pill within the lane */
  background-clip: content-box; /* paint only inside the transparent border */
  border-radius: 999px;
  min-height: 32px; /* a long transcript still leaves something to grab */
}
#log::-webkit-scrollbar-thumb:hover,
#setup::-webkit-scrollbar-thumb:hover {
  background-color: #6b675f;
}
.msg { max-width: 92%; padding: 8px 11px; border-radius: 10px; white-space: pre-wrap; word-break: break-word; }
.msg.user { align-self: flex-end; background: var(--accent-soft); border: 1px solid rgba(194, 112, 61, 0.35); }
.msg.assistant { align-self: flex-start; background: var(--panel); border: 1px solid var(--line); }
.tool {
  align-self: flex-start; max-width: 92%; padding: 5px 9px; border-left: 2px solid var(--accent);
  background: var(--panel); font: 11.5px/1.4 ui-monospace, monospace; color: var(--muted); word-break: break-all;
}
.tool .ok { color: var(--ok); }
.tool .err { color: var(--err); }
#composer { display: flex; gap: 8px; padding: 10px 12px; border-top: 1px solid var(--line); background: var(--panel); }
#prompt {
  flex: 1; resize: none; padding: 8px 10px; border: 1px solid var(--line);
  border-radius: 6px; background: var(--bg); color: var(--text); font: inherit;
}
#prompt:focus { outline: none; border-color: var(--accent); }
#send {
  align-self: flex-end; padding: 8px 14px; border: 0; border-radius: 6px;
  background: var(--accent); color: #fff; font: inherit; font-weight: 600; cursor: pointer;
}
#send:disabled { opacity: 0.5; cursor: default; }
.grip {
  position: absolute; right: 0; bottom: 0; width: 18px; height: 18px;
  z-index: 2; /* above the composer, which reaches the same corner */
  cursor: nwse-resize; background:
    linear-gradient(135deg, transparent 50%, rgba(255,255,255,0.25) 50%, rgba(255,255,255,0.25) 60%, transparent 60%);
}
.grip.hidden { display: none; }
`

const MARKUP = `
<div class="wrap" part="wrap">
  <div class="titlebar" data-drag>
    <span class="name">Folio Agent</span>
    <span id="version" class="version"></span>
    <button type="button" data-collapse title="Collapse" aria-label="Collapse the panel">
      <svg viewBox="0 0 12 12" aria-hidden="true" class="glyph">
        <line x1="2" y1="6" x2="10" y2="6" />
      </svg>
    </button>
    <button type="button" data-close title="Close" aria-label="Close the panel">
      <svg viewBox="0 0 12 12" aria-hidden="true" class="glyph">
        <line x1="2.5" y1="2.5" x2="9.5" y2="9.5" />
        <line x1="9.5" y1="2.5" x2="2.5" y2="9.5" />
      </svg>
    </button>
  </div>

  <form id="setup" hidden>
    <h1>Folio Agent</h1>
    <p class="lead">
      A personal agent for your Folio notes. It talks to a model of your choice
      and works with your notes through Folio's own tools. The key below is
      stored in this browser only (<code>chrome.storage.local</code>) and is
      sent to no one but the endpoint named here. OpenCode Go's endpoint and
      model are filled in already; paste a key and go.
    </p>
    <label for="key">API key</label>
    <input id="key" type="password" autocomplete="off" placeholder="sk-..." />
    <p id="key-note" class="hint" hidden>
      A key is saved in this browser. Leave the field blank to keep it.
    </p>
    <label for="base-url">Base URL (OpenAI-compatible)</label>
    <input id="base-url" type="text" placeholder="https://opencode.ai/inference/go/openai/v1" />
    <label for="model">Model</label>
    <input id="model" type="text" placeholder="deepseek-v4.1-flash" />
    <button type="submit" id="save">Save and start</button>
    <p id="setup-error" class="error" hidden></p>
    <p id="setup-version" class="hint" title="The extension build, from its manifest"></p>
  </form>

  <div id="chat" hidden>
    <header>
      <span id="endpoint" class="endpoint"></span>
      <button id="edit-settings" type="button" title="Change key, endpoint, or model">settings</button>
      <button id="clear" type="button" title="Forget this conversation">clear</button>
    </header>
    <div id="log" aria-live="polite"></div>
    <form id="composer">
      <textarea id="prompt" rows="2" placeholder="Add a task to today: call the dentist"></textarea>
      <button type="submit" id="send">send</button>
    </form>
  </div>
</div>
<div class="grip" data-grip title="Resize"></div>
`

const RELOAD_HINT =
  'Folio is not listening yet. Reload the Folio window once (Ctrl+R) so the extension can join it, then ask again.'

/**
 * Mount the panel into `host`, which must be a shadow root or an element to
 * attach one to. `tools` supplies the page side: list() and call(), so a host
 * decides how the tools are reached and the panel stays unaware.
 */
export async function mountPanel(host, { tools, floating = false }) {
  const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' })
  shadow.innerHTML = `<style>${CSS}</style>${MARKUP}`
  const $ = (id) => shadow.getElementById(id)
  const wrap = shadow.querySelector('.wrap')
  if (!floating) wrap.classList.add('win')
  // The window host has the OS's own resize; only the floating panel needs the
  // grip, and only it is positioned over the page.
  if (!floating) shadow.querySelector('.grip').classList.add('hidden')
  const log = $('log')
  // The build names itself from its own manifest: one source, so the shown
  // version cannot drift from the one the browser loaded.
  const version = `v${chrome.runtime.getManifest().version}`
  $('version').textContent = version
  $('setup-version').textContent = `extension ${version}`

  let settings = null
  let messages = []
  let session = null
  let busy = false

  /* --- settings: the key lives in this browser only --- */

  const store = await chrome.storage.local.get([SETTINGS_KEY, CHAT_KEY, SESSION_KEY])
  settings = store[SETTINGS_KEY] ?? null
  messages = store[CHAT_KEY] ?? []
  session = store[SESSION_KEY] ?? null
  if (!session) session = await newSession()

  async function newSession() {
    const id = crypto.randomUUID()
    await chrome.storage.local.set({ [SESSION_KEY]: id })
    return id
  }

  function showSetup() {
    $('setup').hidden = false
    $('setup-error').hidden = true
    $('chat').hidden = true
    const saved = Boolean(settings?.apiKey)
    $('key').value = ''
    $('key').placeholder = saved ? 'a key is saved; leave blank to keep it' : 'sk-...'
    $('key-note').hidden = !saved
    $('save').textContent = saved ? 'Save' : 'Save and start'
    $('base-url').value = settings?.baseUrl ?? DEFAULT_BASE_URL
    $('model').value = settings?.model ?? DEFAULT_MODEL
    ;(saved ? $('base-url') : $('key')).focus()
  }

  function showChat() {
    $('setup').hidden = true
    $('chat').hidden = false
    $('endpoint').textContent = `${settings.model} @ ${safeHost(settings.baseUrl)}`
    renderLog()
  }

  const safeHost = (url) => {
    try {
      return new URL(url).host
    } catch {
      return url
    }
  }

  $('setup').addEventListener('submit', async (event) => {
    event.preventDefault()
    const error = $('setup-error')
    error.hidden = true
    const key = $('key').value.trim()
    const kept = settings?.apiKey
    if (!key && !kept) {
      error.textContent = 'An API key is required.'
      error.hidden = false
      return
    }
    const baseUrl = ($('base-url').value.trim() || DEFAULT_BASE_URL).replace(/\/+$/, '')
    const model = $('model').value.trim() || DEFAULT_MODEL
    settings = { apiKey: key || kept, baseUrl, model }
    await chrome.storage.local.set({ [SETTINGS_KEY]: settings })
    showChat()
  })

  $('edit-settings').addEventListener('click', () => showSetup())

  /* --- the conversation --- */

  function renderLog() {
    log.replaceChildren()
    for (const message of messages) {
      if (message.role === 'user') bubble('user', message.content)
      else if (message.role === 'assistant' && message.content)
        bubble('assistant', message.content)
    }
    log.scrollTop = log.scrollHeight
  }

  function bubble(kind, text) {
    const node = document.createElement('div')
    node.className = `msg ${kind}`
    node.textContent = text
    log.appendChild(node)
    log.scrollTop = log.scrollHeight
  }

  const saveConversation = () => chrome.storage.local.set({ [CHAT_KEY]: messages })

  $('clear').addEventListener('click', async () => {
    messages = []
    await saveConversation()
    // A new conversation is a new session: the routing hint belongs to the
    // transcript that carried it.
    session = await newSession()
    renderLog()
  })

  /* --- the model, through the service worker (no page CORS, no page hooks) --- */

  async function complete(list) {
    const answer = await chrome.runtime.sendMessage({
      cmd: 'complete',
      settings,
      session,
      system: SYSTEM_PROMPT,
      messages,
      tools: list.map((tool) => ({
        type: 'function',
        function: { name: tool.name, description: tool.description, parameters: tool.parameters },
      })),
    })
    if (!answer || answer.error) throw new Error(answer?.error ?? 'the model call failed')
    return answer.message
  }

  /* --- the loop: words in, tool calls until words out --- */

  async function listTools() {
    const answer = await tools.list()
    if (!answer) throw new Error(RELOAD_HINT)
    // A host reports its own failure (no Folio tab, no content script) in this
    // one field, so the panel has a single place to read refusals from.
    if (answer.error) throw new Error(answer.error)
    if (answer.api === null) {
      throw new Error(
        'This page exposes no model-context interface and the extension could not supply one. Reload the Folio window once.',
      )
    }
    if (answer.tools.length === 0) {
      const source = answer.native ? 'native' : 'supplied by this extension'
      throw new Error(
        `The page exposes the model-context interface (${source}, via ${answer.api}), but Folio registered no tools. That is an older Folio build: check the version badge in the status bar (below v0.104.0).`,
      )
    }
    return answer.tools
  }

  function toolRow(name) {
    const row = document.createElement('div')
    row.className = 'tool'
    row.textContent = `${name}(...)`
    log.appendChild(row)
    log.scrollTop = log.scrollHeight
    return row
  }

  function finishToolRow(row, name, input, outcome) {
    const summary =
      typeof outcome === 'object' && outcome !== null ? JSON.stringify(outcome) : String(outcome)
    const failed = typeof outcome === 'object' && outcome !== null && outcome.ok === false
    const detail = JSON.stringify(input)
    const head = document.createElement('span')
    head.textContent = `${name}(${detail.length > 90 ? `${detail.slice(0, 90)}...` : detail})`
    const tail = document.createElement('span')
    tail.className = failed ? 'err' : 'ok'
    tail.textContent = ` ${failed ? (outcome.error ?? 'refused') : 'ok'}`
    row.replaceChildren(head, tail)
    log.scrollTop = log.scrollHeight
    return { summary, failed }
  }

  async function run(prompt) {
    messages.push({ role: 'user', content: prompt })
    bubble('user', prompt)
    const list = await listTools()
    for (let step = 0; step < MAX_STEPS; step++) {
      const message = await complete(list)
      const calls = message.tool_calls ?? []
      if (calls.length === 0) {
        messages.push({ role: 'assistant', content: message.content ?? '' })
        bubble('assistant', message.content ?? '(no answer)')
        await saveConversation()
        return
      }
      messages.push({ role: 'assistant', content: message.content ?? null, tool_calls: calls })
      if (message.content) bubble('assistant', message.content)
      for (const call of calls) {
        let input = {}
        try {
          input = JSON.parse(call.function.arguments || '{}')
        } catch {
          input = {}
        }
        const row = toolRow(call.function.name)
        const outcome = await tools.call(call.function.name, input)
        const { summary } = finishToolRow(row, call.function.name, input, outcome)
        messages.push({ role: 'tool', tool_call_id: call.id, content: summary })
        await saveConversation()
      }
    }
    const note = { role: 'assistant', content: 'Stopped: the model kept calling tools.' }
    messages.push(note)
    bubble('assistant', note.content)
    await saveConversation()
  }

  /* --- the composer --- */

  $('composer').addEventListener('submit', async (event) => {
    event.preventDefault()
    if (busy) return
    const prompt = $('prompt').value.trim()
    if (!prompt) return
    $('prompt').value = ''
    busy = true
    $('send').disabled = true
    try {
      await run(prompt)
    } catch (error) {
      const text = error?.message ?? String(error)
      const node = document.createElement('div')
      node.className = 'tool'
      const tail = document.createElement('span')
      tail.className = 'err'
      tail.textContent = text
      node.appendChild(tail)
      log.appendChild(node)
      log.scrollTop = log.scrollHeight
      messages.push({ role: 'assistant', content: `Error: ${text}` })
      await saveConversation()
    } finally {
      busy = false
      $('send').disabled = false
      $('prompt').focus()
    }
  })

  $('prompt').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      $('composer').requestSubmit()
    }
  })

  if (settings?.apiKey) showChat()
  else showSetup()

  return { focus: () => ($('prompt') ?? $('key')).focus() }
}
