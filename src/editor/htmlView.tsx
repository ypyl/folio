// The HTML view host (open-html-files-in-app): mounts the `@ypyl/openhtml`
// viewer for an open `.html`/`.htm` file, lazily. The package is imported only
// when an HTML file first opens, so a vault that never holds one never pays for
// it and the offline install does not carry it (vite.config.ts excludes the
// html chunk).
//
// The viewer receives the file's bytes, a label naming the file, Folio's
// external-link policy, and no remote-content notice: Folio's site policy
// blocks remote content app-wide, so the viewer's Show remote content control
// has nothing to offer here. Nothing is written.

import { useEffect, useState } from 'react'
import { openExternal } from '../vault/assetOpen'
import styles from './htmlView.module.css'

type HtmlRuntime = typeof import('./htmlRuntime')

/** One runtime promise while the viewer loads: a second HTML open reuses it,
 *  and a failed import is forgotten so a later open retries the chunk fetch. */
let runtimePromise: Promise<HtmlRuntime> | null = null

function loadHtmlRuntime(): Promise<HtmlRuntime> {
  if (runtimePromise === null) {
    runtimePromise = import('./htmlRuntime').catch((error: unknown) => {
      runtimePromise = null
      throw error
    })
  }
  return runtimePromise
}

/**
 * The charset to pass for a vault HTML file: UTF-8 unless a BOM or a usable
 * in-document charset names another encoding. `@ypyl/openhtml` otherwise falls
 * back to `windows-1252`, which would garble a plain UTF-8 file with no meta tag.
 */
function defaultCharset(bytes: ArrayBuffer): 'utf-8' | undefined {
  const view = new Uint8Array(bytes)
  if (
    (view.length >= 3 && view[0] === 0xef && view[1] === 0xbb && view[2] === 0xbf) ||
    (view.length >= 2 &&
      ((view[0] === 0xff && view[1] === 0xfe) || (view[0] === 0xfe && view[1] === 0xff)))
  ) {
    return undefined
  }
  const head = view.subarray(0, 1024)
  let text = ''
  for (const byte of head) text += String.fromCharCode(byte)
  const pattern = /<meta\b[^>]*?\bcharset\s*=\s*["']?\s*([a-z0-9][a-z0-9._-]*)/gi
  for (const match of text.matchAll(pattern)) {
    try {
      new TextDecoder(match[1])
      return undefined
    } catch {
      // An unknown charset is ignored, like the viewer does.
    }
  }
  return 'utf-8'
}

export function HtmlView({ file }: { file: File }) {
  const [runtime, setRuntime] = useState<HtmlRuntime | null>(null)
  const [failed, setFailed] = useState(false)
  const [bytes, setBytes] = useState<ArrayBuffer | null>(null)
  const [readFailed, setReadFailed] = useState(false)

  useEffect(() => {
    let alive = true
    // Re-opening the same file is a fresh attempt: clear a previous error and
    // retry the chunk fetch (loadHtmlRuntime forgets a rejected import).
    // oxlint-disable-next-line react/set-state-in-effect
    setFailed(false)
    loadHtmlRuntime().then(
      (loaded) => {
        if (alive) setRuntime(loaded)
      },
      () => {
        if (alive) setFailed(true)
      },
    )
    return () => {
      alive = false
    }
  }, [file])

  useEffect(() => {
    let alive = true
    // oxlint-disable-next-line react/set-state-in-effect
    setBytes(null)
    // oxlint-disable-next-line react/set-state-in-effect
    setReadFailed(false)
    file.arrayBuffer().then(
      (buffer) => {
        if (alive) setBytes(buffer)
      },
      () => {
        if (alive) setReadFailed(true)
      },
    )
    return () => {
      alive = false
    }
  }, [file])

  if (failed) {
    return (
      <div className={styles.html} data-html-error="true">
        <p className={styles.notice}>The HTML viewer could not be loaded.</p>
      </div>
    )
  }
  if (readFailed) {
    return (
      <div className={styles.html} data-html-error="true">
        <p className={styles.notice}>The HTML file could not be read.</p>
      </div>
    )
  }
  if (runtime === null || bytes === null) {
    return <div className={styles.html} data-html-loading="true" aria-busy="true" />
  }
  const { OpenhtmlViewer } = runtime
  // shortcut: vault-relative HTML images are not resolved, add a vault resource resolver when users need local images in HTML previews
  // shortcut: a large HTML file parses in the tab with no size cap, add a size limit when a vault-size budget needs it
  return (
    <div className={styles.html} data-html-host="true">
      <OpenhtmlViewer
        html={bytes}
        charset={defaultCharset(bytes)}
        label={file.name}
        onNavigate={openExternal}
        showRemoteContentNotice={false}
      />
    </div>
  )
}
