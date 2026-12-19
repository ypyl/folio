import { describe, expect, it } from 'vitest'
import { features } from './features'

describe('feature flags', () => {
  it('keeps spreadsheets off in the shipped build', () => {
    expect(features.sheets).toBe(import.meta.env.VITE_SHEETS === '1')
    expect(features.sheets).toBe(false)
  })
})
