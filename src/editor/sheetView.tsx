// The spreadsheet host (open-spreadsheets-in-app): mounts the `opencell`
// viewer for an open `.xlsx`/`.xls` file, lazily. The package, its bundled CSS,
// its Mantine provider, and `sheetIsolation.css` are imported only when a
// spreadsheet first opens, so a vault that never holds one never pays for the
// viewer and the offline install does not carry it (vite.config.ts excludes the
// sheets chunk).
//
// The host is deliberately thin: it reads no vault and writes nothing (ADR-0010,
// ADR-0039). App reads the workbook's bytes through the storage seam and hands
// this component a File; the viewer keeps any cell edits in memory, and the
// host offers no save path.

import { useEffect, useRef, useState } from 'react'
import type { CSSVariablesResolver, MantineThemeOverride } from '@mantine/core'
import styles from './sheetView.module.css'

type SheetRuntime = typeof import('./sheetRuntime')

/** One runtime promise for the app's life: a second sheet open reuses the
 *  already-fetched chunk. */
let runtimePromise: Promise<SheetRuntime> | null = null

function loadSheetRuntime(): Promise<SheetRuntime> {
  if (runtimePromise === null) runtimePromise = import('./sheetRuntime')
  return runtimePromise
}

/** Folio's interface font, matching `src/index.css`. */
const FOLIO_FONT = "system-ui, 'Segoe UI', Roboto, sans-serif"

/** Text ink on the ink-blue filled surfaces (warm ivory, never a cool white). */
const FOLIO_ON_BRAND = '#faf9f5'

/** The viewer's Mantine theme, mapped onto Kami's one chromatic scale (the
 *  ink-blue tints over parchment, DESIGN.md) so Mantine's primary-filled and
 *  light roles draw in Folio's brand rather than its stock blue. */
const FOLIO_THEME: MantineThemeOverride = {
  primaryColor: 'folio',
  primaryShade: 8,
  fontFamily: FOLIO_FONT,
  fontSmoothing: true,
  colors: {
    folio: [
      '#eef2f7', // --brand-tint
      '#e4ecf5', // --chip-bg
      '#d6e2ee',
      '#b9cce0',
      '#96b0cd',
      '#7393b7',
      '#4f77a0',
      '#2d5a8a', // --brand-light
      '#1b365d', // --brand
      '#142a47',
    ],
  },
}

/** Shared Mantine variables overridden with Folio's tokens. The resolver is
 *  deep-merged over Mantine's default resolver, so only these keys change. */
const FOLIO_VARIABLES: Record<string, string> = {
  '--mantine-color-white': FOLIO_ON_BRAND,
  '--mantine-color-black': 'var(--near-black)',
  '--mantine-font-family': FOLIO_FONT,
  '--mantine-font-family-headings': FOLIO_FONT,
  '--mantine-font-family-monospace': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  '--mantine-line-height': '1.5',
  '--mantine-radius-default': '8px',
  '--mantine-primary-color-filled': 'var(--brand)',
  '--mantine-primary-color-filled-hover': 'var(--brand-light)',
  '--mantine-primary-color-light': 'var(--brand-tint)',
  '--mantine-primary-color-light-hover': 'var(--chip-bg)',
  '--mantine-primary-color-light-color': 'var(--brand)',
}

/** Light-scheme variables overridden with Folio's tokens; the viewer is forced
 *  to the light scheme so a dark OS preference cannot recolour it. */
const FOLIO_LIGHT: Record<string, string> = {
  '--mantine-color-scheme': 'light',
  '--mantine-color-body': 'var(--parchment)',
  '--mantine-color-text': 'var(--near-black)',
  '--mantine-color-dimmed': 'var(--stone)',
  '--mantine-color-placeholder': 'var(--stone)',
  '--mantine-color-anchor': 'var(--brand)',
  '--mantine-color-default': 'var(--ivory)',
  '--mantine-color-default-hover': 'var(--warm-sand)',
  '--mantine-color-default-color': 'var(--near-black)',
  '--mantine-color-default-border': 'var(--border)',
  '--mantine-color-disabled': 'var(--warm-sand)',
  '--mantine-color-disabled-color': 'var(--stone)',
  '--mantine-color-disabled-border': 'var(--border)',
}

const FOLIO_CSS_VARIABLES: CSSVariablesResolver = () => ({
  variables: FOLIO_VARIABLES,
  light: FOLIO_LIGHT,
  dark: {},
})

/** A stable selector for the host element: Mantine's variables and colour
 *  scheme are emitted for this element instead of `:root`, so the theme stays
 *  inside the sheet view. */
const HOST_SELECTOR = '[data-sheet-host]'

export function SheetView({ file }: { file: File }) {
  const [runtime, setRuntime] = useState<SheetRuntime | null>(null)
  const [failed, setFailed] = useState(false)
  const hostRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    loadSheetRuntime()
      .then((loaded) => {
        if (alive) setRuntime(loaded)
      })
      .catch(() => {
        if (alive) setFailed(true)
      })
    return () => {
      alive = false
    }
  }, [])

  if (failed) {
    return (
      <div className={styles.sheet} data-sheet-error="true">
        <p className={styles.notice}>The spreadsheet viewer could not be loaded.</p>
      </div>
    )
  }
  if (runtime === null) {
    return <div className={styles.sheet} data-sheet-loading="true" aria-busy="true" />
  }
  const { MantineProvider, OpencellViewer } = runtime
  return (
    <div className={styles.sheet} data-sheet-host="true" ref={hostRef}>
      <MantineProvider
        theme={FOLIO_THEME}
        forceColorScheme="light"
        cssVariablesSelector={HOST_SELECTOR}
        getRootElement={() => hostRef.current ?? undefined}
        cssVariablesResolver={FOLIO_CSS_VARIABLES}
      >
        <OpencellViewer file={file} />
      </MantineProvider>
    </div>
  )
}
