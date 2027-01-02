import { afterEach, describe, expect, it, vi } from 'vitest'
import { readPrerelease, writePrerelease } from './prerelease'

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('prerelease mode (restored for open-html-files-in-app)', () => {
  it('is off by default', () => {
    expect(readPrerelease()).toBe(false)
  })

  it('The mode survives a reload', () => {
    writePrerelease(true)
    expect(readPrerelease()).toBe(true)
    writePrerelease(false)
    expect(readPrerelease()).toBe(false)
  })

  it('Without browser storage the mode reads as off', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('unavailable')
    })
    expect(readPrerelease()).toBe(false)
  })

  it('does not throw when writing to unavailable storage', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('unavailable')
    })
    expect(() => writePrerelease(true)).not.toThrow()
  })
})
