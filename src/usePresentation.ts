import { useCallback, useRef, useState, type RefObject } from 'react'
import { deriveSlides } from './presentation/slides'
import type { StaticBlock } from './editor/editor'

// The presentation deck's flow (add-presentations, design D2/D3): the deck is
// derived once from the live editor document when the Present control is
// activated, and held until the deck closes. The open page is live now;
// another page is opened first, and its deck is derived when the editor
// reports ready (navigate-then-present) rather than from a second Markdown
// render path. Extracted from App so the composition hands the pane one
// ready callback and this file owns the deck's state machine.

export function usePresentation({
  activePath,
  activePathRef,
  select,
  staticBlocks,
}: {
  /** The open page's path, or null: presenting it is live, presenting another
   *  opens it first. */
  activePath: string | null
  /** The open path read at ready time: a mount for any other page is a
   *  no-op, so React's StrictMode double-mount cannot present twice. */
  activePathRef: RefObject<string | null>
  /** Open a page, the way choosing a row does. */
  select: (path: string) => void
  /** The live editor's serialized blocks: the deck is derived from the
   *  document, so unsaved draft edits present and no vault file is read. */
  staticBlocks: () => StaticBlock[]
}): {
  /** The derived deck, or null while no presentation is open. */
  slides: string[] | null
  /** Present a page: derive its deck now when it is open, open it first when
   *  it is not. */
  present: (path: string) => void
  /** Consume an editor mount: derive the pending page's deck once its editor
   *  has applied its content. */
  editorReady: () => void
  /** Close the deck: a state flip, so the editor underneath returns exactly as
   *  it was, and nothing is written to the vault. */
  close: () => void
} {
  const [slides, setSlides] = useState<string[] | null>(null)
  const pendingPresent = useRef<string | null>(null)

  const present = useCallback(
    (path: string) => {
      if (path === activePath) {
        setSlides(deriveSlides(staticBlocks()))
        return
      }
      pendingPresent.current = path
      select(path)
    },
    [activePath, select, staticBlocks],
  )

  const editorReady = useCallback(() => {
    const target = pendingPresent.current
    if (target !== null && target === activePathRef.current) {
      pendingPresent.current = null
      setSlides(deriveSlides(staticBlocks()))
    }
  }, [activePathRef, staticBlocks])

  return { slides, present, editorReady, close: () => setSlides(null) }
}
