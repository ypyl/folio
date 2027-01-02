import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const runtime = vi.hoisted(() => ({ loads: 0 }))

vi.mock('./sheetRuntime', () => {
  runtime.loads += 1
  throw new Error('chunk failed')
})

describe('SheetView load failure', () => {
  it('reports a viewer that could not be loaded', async () => {
    const { SheetView } = await import('./sheetView')
    expect(runtime.loads).toBe(0)

    render(<SheetView file={new File(['bytes'], 'q3.xlsx')} />)
    await waitFor(() => screen.getByText('The spreadsheet viewer could not be loaded.'))
    expect(runtime.loads).toBe(1)
    expect(screen.queryByTestId('opencell-viewer')).toBeNull()
  })
})
