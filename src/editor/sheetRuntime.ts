// The lazy half of the sheet view (open-spreadsheets-in-app): everything that
// imports `@ypyl/opencell` and its bundled Mantine/recharts dependencies.
// `SheetView` imports this module dynamically only when a spreadsheet first
// opens, so the entry bundle and the offline precache stay free of the viewer.
// `@ypyl/opencell`'s stylesheet is imported before the isolation rules that
// restore Folio's base surface rules after Mantine's global reset.

import '@ypyl/opencell/styles.css'
import './sheetIsolation.css'

export { MantineProvider } from '@mantine/core'
export { OpencellViewer } from '@ypyl/opencell'
