import { addVitePlugin } from '@nuxt/kit'
import type { Nuxt } from '@nuxt/schema'

import type { SplitOptions } from '../core/types'
import type { MinifierOptions } from './minify'
import { cssSplitterDevtoolsPlugin, DEVTOOLS_ROUTE } from './server'
import { getReportPath } from './storage'

/** The part of a Nuxt DevTools custom tab this module sets. */
interface DevtoolsTab {
  name: string
  title: string
  icon: string
  view: { type: 'iframe', src: string }
}

/**
 * `devtools:customTabs` is declared by `@nuxt/devtools-kit`. Typed locally so the module needs no
 * dependency on it: DevTools calls the hook when it is installed, and nothing calls it otherwise.
 */
type CustomTabsHook = (name: 'devtools:customTabs', callback: (tabs: DevtoolsTab[]) => void) => void

export function joinRoute(base: string, route: string): string {
  const prefix = base.replace(/^\.?\/*/, '/').replace(/\/+$/, '')
  return `${prefix}/${route}`
}

export interface DevtoolsSetupOptions {
  splitOptions: SplitOptions
  asyncChunks: boolean
  assetsDir: string
}

/** Dev only: serves the "CSS Splitter" page and adds it as a Nuxt DevTools tab. */
export function setupDevtools(nuxt: Nuxt, options: DevtoolsSetupOptions): void {
  const route = joinRoute(nuxt.options.app.baseURL || '/', DEVTOOLS_ROUTE)
  const build = nuxt.options.vite.build ?? {}

  addVitePlugin(() => cssSplitterDevtoolsPlugin({
    route,
    assetsDir: options.assetsDir,
    splitOptions: options.splitOptions,
    asyncChunks: options.asyncChunks,
    reportPath: getReportPath(nuxt.options.rootDir),
    minifier: {
      paths: [nuxt.options.rootDir, ...nuxt.options.modulesDir],
      ...(build.cssMinify !== undefined ? { cssMinify: build.cssMinify as MinifierOptions['cssMinify'] } : {}),
      ...(build.cssTarget !== undefined ? { cssTarget: build.cssTarget } : {}),
      ...(nuxt.options.vite.css?.lightningcss ? { lightningcss: nuxt.options.vite.css.lightningcss as Record<string, unknown> } : {}),
    },
  }), { server: false, build: false })

  ;(nuxt.hook as unknown as CustomTabsHook)('devtools:customTabs', (tabs) => {
    tabs.push({
      name: 'css-splitter',
      title: 'CSS Splitter',
      icon: `${route}/icon.svg`,
      view: { type: 'iframe', src: `${route}/` },
    })
  })
}
