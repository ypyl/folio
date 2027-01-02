// The place each page was left at (restore-the-place-you-left). The trail says
// which page Back and Forward return to; this says where in that page the reader
// was. Session-only like the trail, and written nowhere (ADR-0001, ADR-0004):
// an offset is a convenience of this window, not a fact about the folder.
//
// Pure functions over a map rather than state: an offset moves on every scroll
// frame, so holding it in React state would render the app per frame. App keeps
// the map in a ref and calls these; the trail it is pruned against stays the one
// source of which pages a step can reach.

import type { Trail } from './history'

/** The offset each page was left at, keyed by page path. A page left at the top
 *  holds no entry, so the map holds only pages a step would actually restore. */
export type Places = Map<string, number>

/** Where a page was left, or undefined when it was left at the top (or was
 *  never left at all). */
export function placeOf(places: Places, path: string): number | undefined {
  return places.get(path)
}

/** Forget one page's place. */
export function forgetPlace(places: Places, path: string): void {
  places.delete(path)
}

/** Record where a page was left. A page left at the top holds no entry, so
 *  scrolling back up clears the one an earlier scroll wrote; a repeat of the
 *  recorded offset writes nothing. One integer per scroll event, no allocation. */
export function rememberPlace(places: Places, path: string, top: number): void {
  if (top <= 0) {
    if (places.has(path)) forgetPlace(places, path)
    return
  }
  if (places.get(path) === top) return
  places.set(path, top)
}

/** Drop every place the trail no longer holds, so the memory is bounded by the
 *  trail's cap instead of growing with the session. O(cap) per navigation. */
export function prunePlaces(places: Places, trail: Trail): void {
  if (places.size === 0) return
  const live = new Set(trail.entries)
  for (const path of places.keys()) {
    if (!live.has(path)) places.delete(path)
  }
}
