import type { Plugin } from 'vite'

import { processCssAssets } from '../core/process'
import type { ProcessOptions, ProcessResult } from '../core/process'
import { getAsyncCss } from './chunks'
import type { BundleAssetInfo, BundleChunkInfo } from './chunks'

export interface CssSplitterVitePluginOptions extends ProcessOptions {
  /** Split the CSS of chunks loaded on demand too (pages, layouts, lazy components). */
  asyncChunks: boolean
  /**
   * `skipped`: async CSS files left as they are (`asyncChunks: false`).
   * `css`: every CSS file of the bundle before the split, skipped ones included.
   * `async`: CSS files only loaded on demand, split or skipped.
   */
  onResult: (result: ProcessResult, skipped: string[], css: Record<string, string>, async: Set<string>) => void
}

/**
 * Splits the CSS assets of the client bundle right before they are written,
 * so Nitro copies (and computes etags of) the final files itself.
 */
export function cssSplitterVitePlugin(options: CssSplitterVitePluginOptions): Plugin {
  return {
    name: 'nuxt-css-splitter',
    enforce: 'post',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_outputOptions, bundle) {
        const assets: Record<string, string> = {}
        const css: Record<string, string> = {}
        const asyncCss = getAsyncCss(bundle as Record<string, BundleChunkInfo | BundleAssetInfo>)
        const skipped: string[] = []

        for (const [fileName, output] of Object.entries(bundle)) {
          if (output.type !== 'asset' || !fileName.endsWith('.css'))
            continue
          css[fileName] = typeof output.source === 'string' ? output.source : new TextDecoder().decode(output.source)
          if (!options.asyncChunks && asyncCss.has(fileName)) {
            skipped.push(fileName)
            continue
          }
          assets[fileName] = css[fileName]
        }

        const result = processCssAssets(assets, options)

        for (const [fileName, css] of Object.entries(result.updated)) {
          const output = bundle[fileName]
          if (output?.type === 'asset')
            output.source = css
        }

        for (const [fileName, css] of Object.entries(result.emitted)) {
          if (!bundle[fileName])
            this.emitFile({ type: 'asset', fileName, source: css })
        }

        options.onResult(result, skipped.sort(), css, asyncCss)
      },
    },
  }
}
