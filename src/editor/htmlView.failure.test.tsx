import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const runtime = vi.hoisted(() => ({ loads: 0 }))

vi.mock('./htmlRuntime', () => {
  runtime.loads += 1
  if (runtime.loads === 1) throw new Error('chunk failed')
  return {
    OpenhtmlViewer: () => <div data-testid="openhtml-viewer" />,
  }
})

describe('HtmlView load failure', () => {
  it('reports a viewer that could not be loaded', async () => {
    const { HtmlView } = await import('./htmlView')
    expect(runtime.loads).toBe(0)

    const { rerender } = render(<HtmlView file={new File(['<p>Hi</p>'], 'report.html')} />)
    await waitFor(() => screen.getByText('The HTML viewer could not be loaded.'))
    expect(runtime.loads).toBe(1)
    expect(screen.queryByTestId('openhtml-viewer')).toBeNull()

    // Re-opening the same file retries the chunk in the same instance instead
    // of keeping the rejection forever.
    rerender(<HtmlView file={new File(['<p>Hi</p>'], 'report.html')} />)
    await screen.findByTestId('openhtml-viewer')
    expect(runtime.loads).toBe(2)
  })
})
