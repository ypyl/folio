import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The runtime module is mocked so the test observes when it is imported without
// loading @ypyl/openhtml into jsdom (open-html-files-in-app).
const runtime = vi.hoisted(() => ({
  loads: 0,
  props: [] as Array<{
    html: ArrayBuffer
    charset?: string
    label?: string
    onNavigate?: (href: string) => void
    showRemoteContentNotice?: boolean
  }>,
}))

vi.mock('./htmlRuntime', () => {
  runtime.loads += 1
  return {
    OpenhtmlViewer: (props: {
      html: ArrayBuffer
      charset?: string
      label?: string
      onNavigate?: (href: string) => void
      showRemoteContentNotice?: boolean
    }) => {
      runtime.props.push(props)
      return (
        <div
          data-testid="openhtml-viewer"
          data-label={props.label}
          data-bytes={new TextDecoder().decode(props.html)}
          data-charset={props.charset ?? 'none'}
          data-notice={String(props.showRemoteContentNotice)}
          data-nav={typeof props.onNavigate}
        />
      )
    },
  }
})

beforeEach(() => {
  runtime.loads = 0
  runtime.props.length = 0
})

describe('HtmlView', () => {
  it('Starting the app fetches no HTML viewer', async () => {
    await import('./htmlView')
    expect(runtime.loads).toBe(0)
  })

  it('Opening an HTML file loads the viewer', async () => {
    const { HtmlView } = await import('./htmlView')
    expect(runtime.loads).toBe(0)

    const file = new File(['<p>Hello</p>'], 'report.html', { type: 'text/html' })
    const { unmount } = render(<HtmlView file={file} />)
    expect(runtime.loads).toBe(0)
    expect(document.querySelector('[data-html-loading]')).not.toBeNull()

    const viewer = await screen.findByTestId('openhtml-viewer')
    expect(runtime.loads).toBe(1)
    expect(viewer.getAttribute('data-label')).toBe('report.html')
    expect(viewer.getAttribute('data-bytes')).toBe('<p>Hello</p>')
    expect(viewer.getAttribute('data-notice')).toBe('false')
    expect(viewer.getAttribute('data-nav')).toBe('function')
    expect(viewer.getAttribute('data-charset')).toBe('utf-8')
    expect(document.querySelector('[data-html-host]')).not.toBeNull()

    unmount()
    render(<HtmlView file={file} />)
    await screen.findByTestId('openhtml-viewer')
    expect(runtime.loads).toBe(1)
  })

  it('keeps a declared meta charset and a BOM', async () => {
    const { HtmlView } = await import('./htmlView')
    const declared = new File(['<meta charset="windows-1252"><p>caf\u00e9</p>'], 'legacy.html', {
      type: 'text/html',
    })
    const { unmount } = render(<HtmlView file={declared} />)
    const first = await screen.findByTestId('openhtml-viewer')
    expect(first.getAttribute('data-charset')).toBe('none')
    unmount()

    const bom = new File([new Uint8Array([0xef, 0xbb, 0xbf, 0x3c, 0x70, 0x3e])], 'bom.html')
    render(<HtmlView file={bom} />)
    const second = await screen.findByTestId('openhtml-viewer')
    expect(second.getAttribute('data-charset')).toBe('none')
  })
})
