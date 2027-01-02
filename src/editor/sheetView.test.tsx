import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The runtime module is mocked so the test observes when it is imported without
// loading @ypyl/opencell or its CSS into jsdom (open-spreadsheets-in-app).
const runtime = vi.hoisted(() => ({ loads: 0 }))

vi.mock('./sheetRuntime', () => {
  runtime.loads += 1
  return {
    MantineProvider: ({ children }: { children: ReactNode }) => (
      <div data-testid="mantine-provider">{children}</div>
    ),
    OpencellViewer: ({ file }: { file: File }) => (
      <div data-testid="opencell-viewer" data-name={file.name} data-size={file.size} />
    ),
  }
})

beforeEach(() => {
  runtime.loads = 0
})

describe('SheetView', () => {
  it('loads the viewer lazily, once, and renders the workbook file', async () => {
    const { SheetView } = await import('./sheetView')
    expect(runtime.loads).toBe(0)

    const file = new File(['bytes'], 'q3.xlsx', { type: 'application/vnd.ms-excel' })
    const { unmount } = render(<SheetView file={file} />)
    expect(runtime.loads).toBe(0)
    expect(document.querySelector('[data-sheet-loading]')).not.toBeNull()

    const viewer = await screen.findByTestId('opencell-viewer')
    expect(runtime.loads).toBe(1)
    expect(viewer.getAttribute('data-name')).toBe('q3.xlsx')
    expect(viewer.getAttribute('data-size')).toBe('5')
    expect(screen.getByTestId('mantine-provider').contains(viewer)).toBe(true)
    expect(document.querySelector('[data-sheet-host]')).not.toBeNull()

    unmount()
    render(<SheetView file={file} />)
    await screen.findByTestId('opencell-viewer')
    expect(runtime.loads).toBe(1)
  })
})
