import { describe, expect, it } from 'vitest'
import { HISTORY_CAP, EMPTY_TRAIL, appendTrail, stepTrail, type Trail } from './history'
import { forgetPlace, placeOf, prunePlaces, rememberPlace, type Places } from './places'

const places = (entries: [string, number][] = []): Places => new Map(entries)
const trail = (entries: string[], cursor = entries.length - 1): Trail => ({ entries, cursor })

describe('rememberPlace (restore-the-place-you-left)', () => {
  it('records where a page was left', () => {
    const map = places()
    rememberPlace(map, 'a.md', 480)
    expect(placeOf(map, 'a.md')).toBe(480)
  })

  it('keeps the latest offset, so a later scroll wins', () => {
    const map = places()
    rememberPlace(map, 'a.md', 480)
    rememberPlace(map, 'a.md', 120)
    expect(placeOf(map, 'a.md')).toBe(120)
  })

  it('holds nothing for a page left at the top', () => {
    const map = places()
    rememberPlace(map, 'a.md', 480)
    rememberPlace(map, 'a.md', 0)
    expect(placeOf(map, 'a.md')).toBeUndefined()
    expect(map.size).toBe(0)
  })

  it('records nothing for a page that was never scrolled', () => {
    const map = places()
    rememberPlace(map, 'a.md', 0)
    expect(map.size).toBe(0)
  })

  it('is per page, so one page keeps its place while another is opened', () => {
    const map = places()
    rememberPlace(map, 'a.md', 300)
    rememberPlace(map, 'b.md', 40)
    expect(placeOf(map, 'a.md')).toBe(300)
    expect(placeOf(map, 'b.md')).toBe(40)
  })

  it('writes nothing when the offset is the one already recorded', () => {
    // App calls this once per scroll event, so a repeat must not touch the map.
    const map = places([['a.md', 300]])
    const set = new Set<string>()
    const original = map.set.bind(map)
    map.set = (path: string, top: number) => {
      set.add(path)
      return original(path, top)
    }
    rememberPlace(map, 'a.md', 300)
    expect([...set]).toEqual([])
  })
})

describe('forgetPlace', () => {
  it('drops one page and leaves the rest', () => {
    const map = places([
      ['a.md', 300],
      ['b.md', 40],
    ])
    forgetPlace(map, 'a.md')
    expect(placeOf(map, 'a.md')).toBeUndefined()
    expect(placeOf(map, 'b.md')).toBe(40)
  })
})

describe('prunePlaces', () => {
  it('drops the places the trail no longer holds', () => {
    const map = places([
      ['a.md', 300],
      ['gone.md', 90],
    ])
    prunePlaces(map, trail(['a.md', 'b.md']))
    expect(placeOf(map, 'a.md')).toBe(300)
    expect(placeOf(map, 'gone.md')).toBeUndefined()
  })

  it('keeps a place on a page the trail still holds behind the cursor', () => {
    const map = places([
      ['a.md', 300],
      ['b.md', 90],
    ])
    // A step in the middle: both entries are reachable, so both places stay.
    prunePlaces(map, trail(['a.md', 'b.md'], 0))
    expect(placeOf(map, 'a.md')).toBe(300)
    expect(placeOf(map, 'b.md')).toBe(90)
  })

  it('drops every place when the trail is cleared', () => {
    const map = places([['a.md', 300]])
    prunePlaces(map, EMPTY_TRAIL)
    expect(map.size).toBe(0)
  })

  it('stays bounded by the trail cap however long the session runs', () => {
    const map = places()
    let current: Trail = EMPTY_TRAIL
    for (let i = 0; i < HISTORY_CAP * 3; i++) {
      const path = `p${i}.md`
      rememberPlace(map, path, i + 1)
      current = appendTrail(current, path)
      prunePlaces(map, current)
    }
    // Every place the trail dropped went with it, so the map never holds more
    // than a trail's worth of places.
    expect(map.size).toBeLessThanOrEqual(HISTORY_CAP)
    expect(map.size).toBe(HISTORY_CAP)
    // The oldest page left is gone; the newest is held.
    expect(placeOf(map, 'p0.md')).toBeUndefined()
    expect(placeOf(map, `p${HISTORY_CAP * 3 - 1}.md`)).toBe(HISTORY_CAP * 3)
  })

  it('keeps the places of the entries a step walks back through', () => {
    const map = places()
    let current: Trail = EMPTY_TRAIL
    for (const path of ['a.md', 'b.md', 'c.md']) {
      rememberPlace(map, path, 100)
      current = appendTrail(current, path)
      prunePlaces(map, current)
    }
    current = stepTrail(current, -1)
    prunePlaces(map, current)
    current = stepTrail(current, -1)
    prunePlaces(map, current)
    // Stepping never discards an entry, so it never discards a place.
    expect([...map.keys()].sort()).toEqual(['a.md', 'b.md', 'c.md'])
  })
})
