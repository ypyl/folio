import { createReadStream, existsSync } from 'node:fs'
import { cp, mkdir } from 'node:fs/promises'
import { join, normalize } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { CONTENT_SECURITY_POLICY } from './src/csp.ts'

// https://vite.dev/config/
// GitHub Pages serves the app from /folio/, so CI builds with GITHUB_PAGES=1.
// Local dev and preview keep the root base.
const base = process.env.GITHUB_PAGES ? '/folio/' : '/'

// Excalidraw loads its hand-drawn fonts from `EXCALIDRAW_ASSET_PATH` at
// runtime, not through the bundler (add-whiteboards, design D6). They ship
// inside the package, so the app serves them from its own origin instead of the
// package's CDN fallback: no repo copy, no new dependency, and the offline
// install stays self-contained. `boardView.tsx` points the asset path at
// `<base>excalidraw-assets/`; this plugin answers that path in dev and copies
// the fonts into the build.
const EXCALIDRAW_FONTS = 'node_modules/@excalidraw/excalidraw/dist/prod/fonts'
const EXCALIDRAW_ASSETS = 'excalidraw-assets'

function excalidrawFonts(): Plugin {
  const root = join(process.cwd(), EXCALIDRAW_FONTS)
  const prefix = `${EXCALIDRAW_ASSETS}/fonts/`
  return {
    name: 'folio:excalidraw-fonts',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const at = (req.url ?? '').indexOf(prefix)
        if (at === -1) return next()
        // A malformed escape is a URL this plugin did not write: pass it on
        // (the static handler answers 404) instead of throwing a URIError that
        // Vite logs as a stack trace.
        let rel
        try {
          rel = decodeURIComponent((req.url ?? '').slice(at + prefix.length).split('?')[0])
        } catch {
          return next()
        }
        const file = normalize(join(root, rel))
        // A path that escapes the fonts directory is not ours to serve.
        if (!file.startsWith(root) || !existsSync(file)) return next()
        res.setHeader('Content-Type', 'font/woff2')
        createReadStream(file).pipe(res)
      })
    },
    async closeBundle() {
      await mkdir(join(process.cwd(), 'dist', EXCALIDRAW_ASSETS), { recursive: true })
      await cp(root, join(process.cwd(), 'dist', EXCALIDRAW_ASSETS, 'fonts'), { recursive: true })
    },
  }
}

// The production HTML carries the app's Content-Security-Policy as a meta tag
// (harden-untrusted-vault-content). Only the build gets it: the dev server's
// inline React refresh preamble and HMR websocket need inline script and a
// connection the shipped page never uses.
function contentSecurityPolicy(): Plugin {
  return {
    name: 'folio:csp',
    apply: 'build',
    transformIndexHtml() {
      return [
        {
          tag: 'meta',
          attrs: {
            'http-equiv': 'Content-Security-Policy',
            content: CONTENT_SECURITY_POLICY,
          },
          injectTo: 'head-prepend',
        },
      ]
    },
  }
}

export default defineConfig({
  base,
  // The demo vault's workbook is a real file under `src/demo/vault/assets/`,
  // imported as a base64 data URL (`?inline`) so the in-memory demo storage
  // holds the same bytes a folder would. Register the extension as an asset.
  assetsInclude: ['**/*.xlsx'],
  plugins: [
    react(),
    excalidrawFonts(),
    contentSecurityPolicy(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['folio-mark.svg'],
      manifest: {
        name: 'Folio',
        short_name: 'Folio',
        description:
          'A lightweight, local-first alternative to Logseq. Your Markdown folder is the database.',
        theme_color: '#1B365D',
        background_color: '#f5f4ed',
        display: 'standalone',
        // Relative so the manifest resolves correctly under any base path.
        start_url: './',
        // A stable identity across deploys (make-the-phone-read-like-an-app), so
        // an installed app updates instead of being treated as a new one.
        id: './',
        categories: ['productivity', 'utilities'],
        // Chrome's richer install dialog shows narrow screenshots; these are the
        // phone layout, captured at 390x844 CSS pixels and 2x.
        screenshots: [
          {
            src: 'screenshot-notes.png',
            sizes: '780x1688',
            type: 'image/png',
            form_factor: 'narrow',
            label: 'The notes list, journal calendar, and folders rail',
          },
          {
            src: 'screenshot-page.png',
            sizes: '780x1688',
            type: 'image/png',
            form_factor: 'narrow',
            label: 'A page in the editor, with its title and actions',
          },
        ],
        // Opaque, full-bleed squares: the mark sits in the 80% maskable safe
        // zone and the navy reaches every edge, so a launcher that masks the
        // icon (or draws it inside a legacy circle) has no transparent corner
        // to composite a light background through.
        icons: [
          {
            src: 'app-icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'app-icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'app-icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // The board editor is lazy and must not be part of the offline install
        // (add-whiteboards, design D6): installing the PWA should not download
        // a ~3 MB canvas app and its fonts for a vault that may never hold a
        // board. It is fetched on the first board open instead.
        globIgnores: [
          '**/excalidraw-*.js',
          '**/excalidraw-*.css',
          '**/excalidraw-assets/**',
          // The diagram engine is reached the same way (add-mermaid-diagrams): a
          // page that holds a mermaid fence fetches it, a vault that holds none
          // never does, so the offline install carries neither engine.
          '**/mermaid-*.js',
          '**/mermaid-*.css',
          // The spreadsheet viewer (open-spreadsheets-in-app) and the libraries
          // it shares with the diagram engine ride their own lazy chunks: a
          // vault with no spreadsheet or diagram never fetches them, and the
          // offline install carries neither.
          '**/sheets-*.js',
          '**/sheets-*.css',
          // The HTML viewer (open-html-files-in-app) rides its own lazy chunk
          // too: a vault with no HTML file never fetches it, and the offline
          // install does not carry it.
          '**/html-*.js',
          '**/lazy-shared-*.js',
        ],
        navigateFallback: `${base}index.html`,
      },
      devOptions: {
        enabled: true,
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        // Give the board editor a deterministic chunk name so the precache
        // exclusion above can name it: Excalidraw, and the mermaid diagram
        // renderers it pulls in for pasted Mermaid text, are captured here —
        // with their board-only dependencies — as they are only reached through
        // the board's dynamic import.
        //
        // `keep-board-chunk-lazy`: the board graph and the app's own static graph
        // share libraries (`react`/`react-dom`, a peer of Excalidraw; `dompurify`,
        // `lodash-es`, `clsx`, `nanoid`, and `@floating-ui` by way of Excalidraw
        // and mermaid) and Vite's preload helper.
        // Capturing those into the board chunk made the entry import it, so the
        // app module-preloaded ~2.3 MB of board editor on every startup. A
        // higher-priority group lifts the shared modules into their own `vendor`
        // chunk — loaded by the entry, reached by both — so the board chunk stays
        // out of the entry graph while its board-only dependencies still ride
        // with it and out of the precache.
        codeSplitting: {
          groups: [
            {
              name: 'vendor',
              test: (id: string) =>
                id === '\0vite/preload-helper.js' ||
                /node_modules[\\/](?:react|react-dom|scheduler|dompurify|@floating-ui|lodash-es|clsx|nanoid)[\\/]/.test(
                  id,
                ),
              priority: 100,
              includeDependenciesRecursively: false,
            },
            {
              // Libraries both lazy engines reach (open-spreadsheets-in-app):
              // the @ypyl/opencell viewer's chart vendor and the mermaid engine
              // share these d3/es-toolkit packages. Giving them one neutral chunk
              // keeps each engine out of the other's graph: opening a sheet
              // fetches this chunk and the sheet chunk, never mermaid, and a
              // diagram never fetches @ypyl/opencell. Higher priority than both
              // engines claims
              // the shared modules from either recursive capture.
              name: 'lazy-shared',
              test: (id: string) =>
                /node_modules[\\/](?:d3-(?:array|color|ease|format|interpolate|path|scale|shape|time|time-format|timer)|internmap|es-toolkit)[\\/]/.test(
                  id,
                ),
              priority: 90,
              includeDependenciesRecursively: false,
            },
            {
              // The diagram engine (add-mermaid-diagrams, design D8): a page's
              // mermaid fence is drawn by the same package the board editor
              // pastes mermaid text with, so the group is the engine and the
              // libraries only a diagram needs. Priority above `excalidraw`
              // takes them out of the board chunk, so opening one diagram does
              // not fetch the board editor; a shared library stays in `vendor`.
              name: 'mermaid',
              // Below `vendor` and `lazy-shared` and above `excalidraw`: below
              // `vendor` so the libraries the app itself uses stay in the
              // entry's chunk and the entry never imports this one, below
              // `lazy-shared` so the engine shares the d3/es-toolkit chunk with
              // the sheet viewer rather than claiming it, above `excalidraw` so
              // the board's capture cannot claim a module the two engines share.
              priority: 80,
              // Everything the engine reaches rides with it, so a fence costs
              // one fetch, and mermaid's own module cycle (its diagram types and
              // its core import each other) stays inside one chunk instead of
              // becoming an inter-chunk cycle.
              includeDependenciesRecursively: true,
              test: (id: string) =>
                /node_modules[\\/](?:mermaid|@mermaid-js|dagre-d3-es|cytoscape|cytoscape-cose-bilkent|cytoscape-fcose|katex|khroma|@upsetjs|d3|d3-[a-z-]+|@iconify|marked|fastdom)[\\/]/.test(
                  id,
                ),
            },
            {
              // The spreadsheet viewer (open-spreadsheets-in-app):
              // @ypyl/opencell, its Mantine/recharts dependencies, and the lazy
              // runtime module that imports them. Higher than `excalidraw` so
              // the board chunk cannot take a shared module, lower than
              // `lazy-shared` and `vendor` so the d3/es-toolkit and React core
              // stay in their own chunks.
              name: 'sheets',
              priority: 70,
              includeDependenciesRecursively: true,
              test: (id: string) =>
                /node_modules[\\/](?:@ypyl[\\/]opencell|@mantine|recharts)[\\/]/.test(id) ||
                /[\\/]src[\\/]editor[\\/]sheetRuntime\.ts$/.test(id),
            },
            {
              // The HTML viewer (open-html-files-in-app): @ypyl/openhtml and the
              // lazy runtime module that imports it. The package has no runtime
              // dependencies of its own, so React stays in `vendor`. Lower than
              // `sheets` and `lazy-shared`/`vendor`, higher than `excalidraw` so
              // the board chunk cannot take a shared module.
              name: 'html',
              priority: 65,
              includeDependenciesRecursively: false,
              test: (id: string) =>
                /node_modules[\\/]@ypyl[\\/]openhtml[\\/]/.test(id) ||
                /[\\/]src[\\/]editor[\\/]htmlRuntime\.ts$/.test(id),
            },
            {
              // The board editor, as one chunk: only the board fetches it, its
              // own modules import each other, and splitting that across chunks
              // made two chunks import each other. Everything only the board
              // reaches rides along; anything the engine also needs was claimed
              // by the groups above.
              name: 'excalidraw',
              priority: 60,
              test: (id: string) => /node_modules[\\/]@excalidraw[\\/]/.test(id),
              includeDependenciesRecursively: true,
            },
          ],
        },
      },
    },
  },
})
