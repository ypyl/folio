import { describe, expect, it } from 'vitest'
import { CONTENT_SECURITY_POLICY } from './csp'

// The policy the production build injects (harden-untrusted-vault-content).
// Pinned as directives rather than a string so a weakened source list fails
// here instead of shipping silently.
const directives = new Map(
  CONTENT_SECURITY_POLICY.split(';')
    .map((part) => part.trim().split(/\s+/))
    .filter(([name]) => name !== '')
    .map(([name, ...sources]) => [name, sources]),
)

describe('the production Content-Security-Policy', () => {
  it('allows scripts only from the app origin, with no inline or eval', () => {
    expect(directives.get('script-src')).toEqual(["'self'"])
    // Inline styles stay allowed for CodeMirror, Excalidraw, Mantine, mermaid;
    // the script directive is the one that must stay strict.
    expect(directives.get('style-src')).toEqual(["'self'", "'unsafe-inline'"])
  })

  it('allows images and media only from the origin, blob, and data', () => {
    expect(directives.get('img-src')).toEqual(["'self'", 'blob:', 'data:'])
    expect(directives.get('media-src')).toEqual(["'self'", 'blob:'])
  })

  it('keeps connections, fonts, and workers on the app origin', () => {
    expect(directives.get('default-src')).toEqual(["'self'"])
    expect(directives.get('connect-src')).toEqual(["'self'"])
    expect(directives.get('font-src')).toEqual(["'self'"])
    expect(directives.get('worker-src')).toEqual(["'self'", 'blob:'])
  })

  it('refuses plugins, foreign bases, form targets, and unnamed frames', () => {
    expect(directives.get('object-src')).toEqual(["'none'"])
    expect(directives.get('base-uri')).toEqual(["'self'"])
    expect(directives.get('form-action')).toEqual(["'none'"])
    // The board editor's sandboxed embeds are the one https frame source.
    expect(directives.get('frame-src')).toEqual(['https:'])
  })
})
