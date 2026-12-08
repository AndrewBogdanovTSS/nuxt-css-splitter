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

/** Tab icon: a stylesheet split into parts. Gray, as DevTools shows it in an `<img>` on light and dark themes. */
export const DEVTOOLS_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#8b8b8b" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="8" height="18" rx="1.5"/><path d="M6 8h2M6 12h2M6 16h2"/><rect x="15" y="3" width="6" height="5" rx="1"/><rect x="15" y="10" width="6" height="4" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/></svg>'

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
