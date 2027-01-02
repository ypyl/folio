import { describe, expect, it } from 'vitest'
import { landingView } from './compactRouting'

// The compact landing rule (add-compact-mobile-shell, design D6), unit-tested
// apart from the hook that applies it: the rule is what a phone's first screen
// is, and the hook's own behavior is pinned by the shell's integration and e2e
// suites, which drive it through the real navigation bar.

describe('landingView (design D6)', () => {
  it('leads with the editor while a vault restores, whatever else is true', () => {
    expect(landingView(true, false, true)).toBe('editor')
  })

  it('leads with the editor when an item is open or no folder is', () => {
    expect(landingView(false, true, true)).toBe('editor')
    expect(landingView(false, true, false)).toBe('editor')
    expect(landingView(false, false, true)).toBe('editor')
  })

  it('leads with the navigation view only when a ready folder has nothing open', () => {
    expect(landingView(false, false, false)).toBe('nav')
  })
})
