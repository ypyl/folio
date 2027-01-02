import { describe, expect, it } from 'vitest'
import { features } from './features'

describe('feature flags', () => {
  it('matches the VITE_HTML build flag', () => {
    expect(features.html).toBe(import.meta.env.VITE_HTML === '1')
  })
})
