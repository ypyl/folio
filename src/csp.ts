// The Content-Security-Policy the production build carries (harden-untrusted-
// vault-content). The built HTML has only same-origin external scripts, so
// `script-src 'self'` holds without `'unsafe-inline'` or `'unsafe-eval'`: a
// `javascript:` link or an injected inline script cannot run. Images and media
// may come from the origin, a `blob:` URL (vault files) or `data:` (icons and
// inline images); scripts may not reach a remote origin through connect, font,
// frame, or worker sources. `frame-src https:` keeps the board editor's
// sandboxed embeds working. It is injected at build time only: Vite's dev
// server injects an inline refresh preamble and opens a websocket.
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  'frame-src https:',
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ')
