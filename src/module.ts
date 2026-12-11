import { addPlugin, addServerPlugin, addTypeTemplate, addVitePlugin, createResolver, defineNuxtModule, useLogger } from '@nuxt/kit'

import { formatReport, formatViewportSummary } from './build/report'
import { cssSplitterVitePlugin } from './build/vite-plugin'
import { resolveSplitOptions } from './core/options'
import type { UserSplitOptions } from './core/options'
import type { ProcessResult } from './core/process'
import type { SplitManifest, SplitOptions } from './core/types'
import { getLoaderCode } from './build/loader-code'
import { createDevtoolsReport } from './devtools/report'
import { setupDevtools } from './devtools/setup'
import { getReportPath, writeBuildReport } from './devtools/storage'

export type {
  AutoReason,
  ForcedPart,
  LayerSplitOptions,
  LayerStrategy,
  JsLoadFlags,
  LoadStrategy,
  ManifestPart,
  MediaMatcher,
  MediaOverride,
  MediaSplitOptions,
  MediaStrategy,
  OrderCheck,
  PartInfo,
  ReorderedPair,
  SizeLimit,
  SizeUnit,
  SplitManifest,
} from './core/types'

export interface ModuleOptions extends UserSplitOptions {
  /**
   * Enable the module. It only works in production builds (`nuxt build` / `nuxt generate`),
   * in development nothing is split.
   * @default true
   */
  enabled?: boolean
  /**
   * Turn off Nuxt `features.inlineStyles`, so pages load their CSS through `<link>` tags
   * that can be split. Inlined `<style>` tags are not split.
   * @default true
   */
  disableInlineStyles?: boolean
  /**
   * Print a report of the split files after the client build.
   * @default true
   */
  report?: boolean
  /**
   * Look for declarations whose winner changes because a rule was moved to a later file,
   * e.g. `@media (min-width: 1000px) { .a { color: blue } } .a { color: red }`.
   * - `'warn'`: list them in the report;
   * - `'error'`: fail the build;
   * - `false`: skip the check.
   * @default 'warn'
   */
  cascadeCheck?: 'warn' | 'error' | false
  /**
   * Split the CSS of chunks loaded on demand too: pages, layouts, lazy components.
   * By default only the CSS loaded with the app (global CSS, Tailwind CSS, UnoCSS) is split:
   * the CSS of a page is usually small, and its parts would cost extra requests on navigation.
   * @default false
   */
  asyncChunks?: boolean
  /**
   * Hold client-side navigation until the parts of the new page whose media matches are loaded,
   * as Vite does for the page's own CSS. A part that fails to load is logged and does not block.
   * Only used with `asyncChunks: true`: otherwise a navigation brings no new parts.
   * @default true
   */
  awaitParts?: boolean
  /**
   * Add a "CSS Splitter" tab to Nuxt DevTools in development (also served at `/__css-splitter/`).
   * It previews the split of the dev CSS with these options (sizes are estimates), and shows the
   * report of the last production build, which `nuxt build` stores in
   * `node_modules/.cache/nuxt-css-splitter/report.json`.
   * `false`: no tab, no route, no stored report.
   * @default true
   */
  devtools?: boolean
}

const VIRTUAL_ID = '#nuxt-css-splitter'

/** Stores the report of the build for the DevTools tab (see `devtools`). Never fails the build. */
function storeBuildReport(
  rootDir: string,
  result: ProcessResult,
  context: { splitOptions: SplitOptions, asyncChunks: boolean, css: Record<string, string>, skipped: string[], async: Set<string>, logger: { warn: (message: string) => void } },
) {
  try {
    const skipped = new Set(context.skipped)
    const pick = (keep: (file: string) => boolean) => Object.fromEntries(Object.entries(context.css).filter(([file]) => keep(file)))
    writeBuildReport(getReportPath(rootDir), createDevtoolsReport(result, {
      kind: 'build',
      options: context.splitOptions,
      asyncChunks: context.asyncChunks,
      sources: pick(file => !skipped.has(file)),
      skipped: pick(file => skipped.has(file)),
      async: context.async,
    }))
  }
  catch (error) {
    context.logger.warn(`Could not store the report for Nuxt DevTools: ${(error as Error).message}`)
  }
}

export default defineNuxtModule<ModuleOptions>({
  meta: {
    name: 'nuxt-css-splitter',
    configKey: 'cssSplitter',
    compatibility: {
      nuxt: '>=4.0.0',
    },
  },
  defaults: {
    enabled: true,
    disableInlineStyles: true,
    report: true,
    cascadeCheck: 'warn',
    asyncChunks: false,
    awaitParts: true,
    devtools: true,
  },
  setup(options, nuxt) {
    const resolver = createResolver(import.meta.url)
    const logger = useLogger('nuxt-css-splitter')

    addTypeTemplate({
      filename: 'types/nuxt-css-splitter.d.ts',
      getContents: () => `declare module '${VIRTUAL_ID}' {
  export const manifest: Record<string, Array<{ file: string, strategy: string, media?: string, layer?: string, renderBlocking?: boolean, preload?: boolean }>>
  export const loaderCode: string
}
`,
    }, { nitro: true, nuxt: true })

    if (!options.enabled || nuxt.options._prepare)
      return

    const splitOptions = { ...resolveSplitOptions(options), cascadeCheck: options.cascadeCheck !== false }
    const assetsDir = nuxt.options.app.buildAssetsDir.replace(/^\/+|\/+$/g, '')

    if (nuxt.options.dev) {
      // Nothing is split in dev: only the DevTools tab.
      if (options.devtools !== false)
        setupDevtools(nuxt, { splitOptions, asyncChunks: !!options.asyncChunks, assetsDir })
      return
    }

    if (options.disableInlineStyles)
      nuxt.options.features.inlineStyles = false

    let manifest: SplitManifest = {}

    addVitePlugin(() => cssSplitterVitePlugin({
      ...splitOptions,
      assetsDir,
      asyncChunks: !!options.asyncChunks,
      onResult(result, skipped, css, asyncCss) {
        manifest = result.manifest
        if (options.devtools !== false)
          storeBuildReport(nuxt.options.rootDir, result, { splitOptions, asyncChunks: !!options.asyncChunks, css, skipped, async: asyncCss, logger })
        const formatted = options.report ? formatReport(result.report) : ''
        if (formatted)
          logger.info(`CSS split:\n${formatted}`)
        if (formatted && options.report)
          logger.info(formatViewportSummary(result, css, Object.keys(css).filter(file => !asyncCss.has(file)).sort()))
        if (options.report && skipped.length > 0)
          logger.info(`CSS of ${skipped.length} async chunk(s) (pages, layouts, lazy components) is not split, set \`cssSplitter.asyncChunks: true\` to split it.`)

        const conflicts = result.report.flatMap(file => file.conflicts.map(c => `${file.file}: ${c}`))
        if (conflicts.length > 0) {
          const message = `Splitting changes the cascade of ${conflicts.length} declaration(s):\n${conflicts.join('\n')}`
          if (options.cascadeCheck === 'error')
            throw new Error(`[nuxt-css-splitter] ${message}\nSet \`cssSplitter.cascadeCheck\` to 'warn' or exclude the media queries / layers.`)
          if (!options.report)
            logger.warn(message)
        }
      },
    }), { server: false, dev: false })

    nuxt.hook('nitro:config', (config) => {
      config.virtual ||= {}
      // Evaluated when Nitro is bundled, after the client build is done.
      config.virtual[VIRTUAL_ID] = () => [
        `export const manifest = ${JSON.stringify(manifest)}`,
        `export const loaderCode = ${JSON.stringify(Object.keys(manifest).length > 0 ? getLoaderCode(manifest) : '')}`,
      ].join('\n')
    })

    addServerPlugin(resolver.resolve('./runtime/server/plugin'))
    if (options.asyncChunks && options.awaitParts !== false)
      addPlugin({ src: resolver.resolve('./runtime/plugin.client'), mode: 'client' })
  },
})
