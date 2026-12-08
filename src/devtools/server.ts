import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin, ViteDevServer } from 'vite'

import type { SplitOptions } from '../core/types'
import { collectDevCss, getClientEntry } from './collect'
import { loadCssMinifier } from './minify'
import type { CssMinifier, MinifierOptions } from './minify'
import { renderPage } from './page'
import { previewCss } from './report'
import type { DevtoolsReport } from './report'
import { getBuildReportTime, readBuildReport } from './storage'

/** Route of the DevTools page, under `app.baseURL`. */
export const DEVTOOLS_ROUTE = '__css-splitter'

/**
 * Tab icon: the project mark, a puzzle with one piece taken out (`.github/assets/mark-*.svg`).
 * Gray and green, as DevTools shows it in an `<img>` on light and dark themes.
 */
export const DEVTOOLS_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><g transform="translate(-1.19 -5.51) scale(1.0475)"><mask id="ncs-mark" maskUnits="userSpaceOnUse" x="-20" y="-20" width="104" height="104"><rect x="-20" y="-20" width="104" height="104" fill="#fff"/><path d="M8.6 21L19.4 21C21.93 21 24 23.07 24 25.6L24 26.6C24 28.2 24.4 29.1 25.5 29C26.3 28.9 26.6 27.8 27.8 27.8C29.1 27.8 29.8 29.2 29.8 31C29.8 32.8 29.1 34.2 27.8 34.2C26.6 34.2 26.3 33.1 25.5 33C24.4 32.9 24 33.8 24 35.4L24 36.4C24 38.93 21.93 41 19.4 41L18.4 41C16.8 41 15.9 40.6 16 39.5C16.1 38.7 17.2 38.4 17.2 37.2C17.2 35.9 15.8 35.2 14 35.2C12.2 35.2 10.8 35.9 10.8 37.2C10.8 38.4 11.9 38.7 12 39.5C12.1 40.6 11.2 41 9.6 41L8.6 41C6.07 41 4 38.93 4 36.4L4 25.6C4 23.07 6.07 21 8.6 21Z" fill="none" stroke="#000" stroke-width="1.4" stroke-linejoin="round"/><path d="M8.6 41L9.6 41C11.2 41 12.1 40.6 12 39.5C11.9 38.7 10.8 38.4 10.8 37.2C10.8 35.9 12.2 35.2 14 35.2C15.8 35.2 17.2 35.9 17.2 37.2C17.2 38.4 16.1 38.7 16 39.5C15.9 40.6 16.8 41 18.4 41L19.4 41C21.93 41 24 43.07 24 45.6L24 46.6C24 48.2 23.6 49.1 22.5 49C21.7 48.9 21.4 47.8 20.2 47.8C18.9 47.8 18.2 49.2 18.2 51C18.2 52.8 18.9 54.2 20.2 54.2C21.4 54.2 21.7 53.1 22.5 53C23.6 52.9 24 53.8 24 55.4L24 56.4C24 58.93 21.93 61 19.4 61L8.6 61C6.07 61 4 58.93 4 56.4L4 45.6C4 43.07 6.07 41 8.6 41Z" fill="none" stroke="#000" stroke-width="1.4" stroke-linejoin="round"/><path d="M28.6 41L29.6 41C31.2 41 32.1 41.4 32 42.5C31.9 43.3 30.8 43.6 30.8 44.8C30.8 46.1 32.2 46.8 34 46.8C35.8 46.8 37.2 46.1 37.2 44.8C37.2 43.6 36.1 43.3 36 42.5C35.9 41.4 36.8 41 38.4 41L39.4 41C41.93 41 44 43.07 44 45.6L44 56.4C44 58.93 41.93 61 39.4 61L28.6 61C26.07 61 24 58.93 24 56.4L24 55.4C24 53.8 23.6 52.9 22.5 53C21.7 53.1 21.4 54.2 20.2 54.2C18.9 54.2 18.2 52.8 18.2 51C18.2 49.2 18.9 47.8 20.2 47.8C21.4 47.8 21.7 48.9 22.5 49C23.6 49.1 24 48.2 24 46.6L24 45.6C24 43.07 26.07 41 28.6 41Z" fill="none" stroke="#000" stroke-width="1.4" stroke-linejoin="round"/><path d="M3.5 26.75L3.5 29.25L6.05 27.71ZM17.25 20.5L14.75 20.5L15.76 23.05ZM3.5 52.75L3.5 55.25L6.05 54.24ZM31.75 61.5L34.25 61.5L32.71 58.95ZM44.5 48.25L44.5 45.75L41.95 46.76Z" fill="#000"/></mask><mask id="ncs-mark-m" maskUnits="userSpaceOnUse" x="-20" y="-20" width="104" height="104"><rect x="-20" y="-20" width="104" height="104" fill="#fff"/><path d="M39.25 20.5L36.75 20.5L38.24 22.35ZM44.5 31.25L44.5 28.75L42.65 30.29Z" fill="#000"/></mask><g mask="url(#ncs-mark)" fill="#8b8b8b"><path d="M8.6 21L19.4 21C21.93 21 24 23.07 24 25.6L24 26.6C24 28.2 24.4 29.1 25.5 29C26.3 28.9 26.6 27.8 27.8 27.8C29.1 27.8 29.8 29.2 29.8 31C29.8 32.8 29.1 34.2 27.8 34.2C26.6 34.2 26.3 33.1 25.5 33C24.4 32.9 24 33.8 24 35.4L24 36.4C24 38.93 21.93 41 19.4 41L18.4 41C16.8 41 15.9 40.6 16 39.5C16.1 38.7 17.2 38.4 17.2 37.2C17.2 35.9 15.8 35.2 14 35.2C12.2 35.2 10.8 35.9 10.8 37.2C10.8 38.4 11.9 38.7 12 39.5C12.1 40.6 11.2 41 9.6 41L8.6 41C6.07 41 4 38.93 4 36.4L4 25.6C4 23.07 6.07 21 8.6 21Z"/><path d="M8.6 41L9.6 41C11.2 41 12.1 40.6 12 39.5C11.9 38.7 10.8 38.4 10.8 37.2C10.8 35.9 12.2 35.2 14 35.2C15.8 35.2 17.2 35.9 17.2 37.2C17.2 38.4 16.1 38.7 16 39.5C15.9 40.6 16.8 41 18.4 41L19.4 41C21.93 41 24 43.07 24 45.6L24 46.6C24 48.2 23.6 49.1 22.5 49C21.7 48.9 21.4 47.8 20.2 47.8C18.9 47.8 18.2 49.2 18.2 51C18.2 52.8 18.9 54.2 20.2 54.2C21.4 54.2 21.7 53.1 22.5 53C23.6 52.9 24 53.8 24 55.4L24 56.4C24 58.93 21.93 61 19.4 61L8.6 61C6.07 61 4 58.93 4 56.4L4 45.6C4 43.07 6.07 41 8.6 41Z"/><path d="M28.6 41L29.6 41C31.2 41 32.1 41.4 32 42.5C31.9 43.3 30.8 43.6 30.8 44.8C30.8 46.1 32.2 46.8 34 46.8C35.8 46.8 37.2 46.1 37.2 44.8C37.2 43.6 36.1 43.3 36 42.5C35.9 41.4 36.8 41 38.4 41L39.4 41C41.93 41 44 43.07 44 45.6L44 56.4C44 58.93 41.93 61 39.4 61L28.6 61C26.07 61 24 58.93 24 56.4L24 55.4C24 53.8 23.6 52.9 22.5 53C21.7 53.1 21.4 54.2 20.2 54.2C18.9 54.2 18.2 52.8 18.2 51C18.2 49.2 18.9 47.8 20.2 47.8C21.4 47.8 21.7 48.9 22.5 49C23.6 49.1 24 48.2 24 46.6L24 45.6C24 43.07 26.07 41 28.6 41Z"/></g><g transform="translate(12 -7) rotate(26 34 31)"><path mask="url(#ncs-mark-m)" d="M28.6 21L39.4 21C41.93 21 44 23.07 44 25.6L44 36.4C44 38.93 41.93 41 39.4 41L38.4 41C36.8 41 35.9 41.4 36 42.5C36.1 43.3 37.2 43.6 37.2 44.8C37.2 46.1 35.8 46.8 34 46.8C32.2 46.8 30.8 46.1 30.8 44.8C30.8 43.6 31.9 43.3 32 42.5C32.1 41.4 31.2 41 29.6 41L28.6 41C26.07 41 24 38.93 24 36.4L24 35.4C24 33.8 24.4 32.9 25.5 33C26.3 33.1 26.6 34.2 27.8 34.2C29.1 34.2 29.8 32.8 29.8 31C29.8 29.2 29.1 27.8 27.8 27.8C26.6 27.8 26.3 28.9 25.5 29C24.4 29.1 24 28.2 24 26.6L24 25.6C24 23.07 26.07 21 28.6 21Z" fill="#00dc82"/></g></g></svg>'

export interface DevtoolsServerOptions {
  /** Full route of the page, `app.baseURL` included, without a trailing slash. */
  route: string
  /** Directory of the CSS assets in the bundle, e.g. `_nuxt`. */
  assetsDir: string
  splitOptions: SplitOptions
  asyncChunks: boolean
  /** Where `nuxt build` stores its report. */
  reportPath: string
  /** `cssTarget` defaults to the one of the resolved Vite config. */
  minifier: MinifierOptions
}

export interface PreviewResponse {
  report?: DevtoolsReport
  error?: string
  /** Modules of the client graph visited to collect the CSS. */
  modules?: number
  /** Time it took, in ms. */
  duration?: number
}

function sendJson(res: ServerResponse, body: unknown, status = 200) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

/**
 * Creates the handler of the DevTools routes, mounted at `options.route`:
 * - `/`: the page shown in the DevTools tab;
 * - `/icon.svg`: the tab icon;
 * - `/api/version`: changes when a file changes or a build report is written (polled by the page);
 * - `/api/preview`: the split of the dev CSS (`PreviewResponse`);
 * - `/api/build`: the report of the last production build, `null` when there is none.
 */
export function createDevtoolsHandler(server: ViteDevServer, options: DevtoolsServerOptions) {
  const session = Date.now().toString(36)
  let changes = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let cache: { key: string, promise: Promise<PreviewResponse> } | undefined
  let minifier: CssMinifier | undefined

  const onChange = (file: string) => {
    if (/[\\/](?:node_modules|\.git|\.output|\.data)[\\/]/.test(file))
      return
    clearTimeout(timer)
    // Debounced: an edit often touches several files, and HMR transforms run first.
    timer = setTimeout(() => changes++, 300)
  }
  server.watcher.on('change', onChange)
  server.watcher.on('add', onChange)
  server.watcher.on('unlink', onChange)

  const computePreview = async (): Promise<PreviewResponse> => {
    const started = Date.now()
    const entry = getClientEntry(server.config)
    if (!entry)
      return { error: 'The client entry of the Vite config could not be found.' }
    minifier ??= loadCssMinifier({ cssTarget: server.config.build.cssTarget, ...options.minifier })
    const collected = await collectDevCss(server, { entry, assetsDir: options.assetsDir })
    const report = await previewCss(collected.sources, {
      ...options.splitOptions,
      assetsDir: options.assetsDir,
      asyncChunks: options.asyncChunks,
      minify: minifier.minify,
      minifier: minifier.name,
      errors: collected.errors,
    })
    return { report, modules: collected.modules, duration: Date.now() - started }
  }

  const getPreview = (force: boolean) => {
    const key = `${session}-${changes}`
    if (force || cache?.key !== key) {
      const promise = computePreview().catch((error: Error) => ({ error: error.stack ?? error.message }))
      cache = { key, promise }
    }
    return cache.promise
  }

  return async (req: IncomingMessage & { originalUrl?: string }, res: ServerResponse, next: (error?: unknown) => void) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost')
      const path = url.pathname

      if (path === '/' || path === '') {
        // Relative URLs of the page need the trailing slash.
        const original = (req.originalUrl ?? req.url ?? '').split('?')[0]!
        if (!original.endsWith('/')) {
          res.statusCode = 302
          res.setHeader('Location', `${options.route}/`)
          res.end()
          return
        }
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        res.setHeader('Cache-Control', 'no-store')
        res.end(renderPage())
        return
      }

      if (path === '/icon.svg') {
        res.setHeader('Content-Type', 'image/svg+xml')
        res.end(DEVTOOLS_ICON)
        return
      }

      if (path === '/api/version')
        return sendJson(res, { preview: `${session}-${changes}`, build: getBuildReportTime(options.reportPath) })

      if (path === '/api/preview')
        return sendJson(res, await getPreview(url.searchParams.has('force')))

      if (path === '/api/build')
        return sendJson(res, readBuildReport(options.reportPath) ?? null)

      next()
    }
    catch (error) {
      next(error)
    }
  }
}

/** Serves the DevTools page and its data from the client dev server (dev only). */
export function cssSplitterDevtoolsPlugin(options: DevtoolsServerOptions): Plugin {
  return {
    name: 'nuxt-css-splitter:devtools',
    apply: 'serve',
    configureServer(server) {
      // Mounted on a path, so Nuxt's dev server forwards these requests to Vite.
      server.middlewares.use(options.route, createDevtoolsHandler(server, options))
    },
  }
}
