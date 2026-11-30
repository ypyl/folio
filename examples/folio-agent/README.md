# Folio Agent — the browser-extension example

A complete, working browser agent for Folio, in about 700 lines and no build
step. It exists to show the shape the app's tool surface is meant for: **Folio
registers tools, an extension owns the conversation**, and nothing about the
agent lives in the app.

![The Folio Agent panel floating over a page: a request to add an empty line between headers, the read_note and edit_note rows it ran, and the answer](docs/panel.png)

## What it demonstrates

- **Tools, not DOM.** The extension never inspects Folio's editor. It calls
  `read_note`, `edit_note`, `add_task`, `current_page`, and the rest, and the app
  performs its own actions — so a write lands in the draft, the save, the index,
  and the activity record exactly as a keystroke would (ADR-0036).
- **A floating panel over the app.** One shadow-root overlay: draggable by its
  titlebar, resizable by its corner grip, foldable down to that titlebar,
  position remembered. The page's DOM hosts it; neither side's CSS can reach the
  other.
- **No flags, no origin trial.** Chromium ships `document.modelContext` behind a
  trial a static deploy cannot join, so the extension injects the W3C polyfill
  where the native interface is absent. A browser agent could not use a shim —
  it needs native support — but this extension *is* the agent, so it can.
- **The key stays local.** Asked once, stored in `chrome.storage.local`, sent
  only to the endpoint you name. Never in the source, never in a vault.

## How the pieces fit

```
panel.js        the one UI: conversation, tool loop, settings (shadow root)
floating.js     the in-page host: overlay, drag, resize, position memory
panel-window.js the window host, for when Folio is not the active tab
main.js         MAIN world: wraps registerTool, holds Folio's live tools
relay.js        the isolated-world bridge between the page and the extension
background.js   opens the panel where Folio can answer, and makes the model call
polyfill.js     @w3c/webmcp-polyfill, vendored (Apache-2.0): the shim
```

The model call runs in the service worker rather than the panel, because a
content script's `fetch` carries the page's origin and the endpoint would need
CORS headers for the Folio origin.

## Use it

1. `npm install` in this folder (only Playwright, for the smoke).
2. Open `edge://extensions` or `chrome://extensions`, turn on **Developer
   mode**, **Load unpacked** → this folder.
3. Reload your Folio window once: the extension joins a page as it loads, so an
   already-open window cannot see it. Until then the toolbar icon shows a `!`
   badge instead of opening a panel it could not fill — reload the page and the
   badge goes away on its own.
4. Click the toolbar icon (or, in an installed app window with no toolbar,
   the browser menu → **Extensions → Folio Agent**).
5. Paste an API key. The endpoint and model arrive prefilled as OpenCode Go
   (`https://opencode.ai/inference/go/openai/v1`, `deepseek-v4.1-flash`);
   another OpenAI-compatible provider is a base URL away.

## The smoke test

```bash
npm run smoke
```

A real Chromium with the extension loaded, against the Folio dev server of the
repository this folder lives in, with a mock endpoint standing in for the model
— no key required. It proves the whole path end to end: the key form, the twelve
tools, `add_task` through Folio's real write path, the record's entry, the
floating panel's drag, resize, and fold, a cleaned transcript keeping the panel's
width, and one stable OpenCode session id across a conversation.

## Notes

- The agent finds Folio in **any window** and uses the one touched last.
- A click never opens a panel that cannot reach Folio. If no open Folio page has
  the extension in it yet, the toolbar shows the `!` badge and the title says to
  reload the page; nothing opens, and nothing half-works.
- The panel names the build it is running: the floating titlebar shows it, the
  window host puts it in the window title, and the settings form spells it out.
  It comes from `manifest.json`, so it is always the version the browser loaded.
- Nothing it can do deletes or renames a file: the surface refuses, and Folio's
  status bar names whatever was done.
- `polyfill.js` is a vendored copy of
  [`@w3c/webmcp-polyfill`](https://www.npmjs.com/package/@w3c/webmcp-polyfill)
  (Apache-2.0, licence header intact). When Chrome ships WebMCP for real it
  steps aside on its own; nothing here needs to change.
