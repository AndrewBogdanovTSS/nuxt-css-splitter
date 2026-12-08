import type { Plugin } from 'vite'

import { processCssAssets } from '../core/process'
import type { ProcessOptions, ProcessResult } from '../core/process'
import { getAsyncCss } from './chunks'
import type { BundleAssetInfo, BundleChunkInfo } from './chunks'

export interface CssSplitterVitePluginOptions extends ProcessOptions {
  /** Split the CSS of chunks loaded on demand too (pages, layouts, lazy components). */
  asyncChunks: boolean
  /** `skipped`: async CSS files left as they are (`asyncChunks: false`). */
  onResult: (result: ProcessResult, skipped: string[]) => void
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
        const asyncCss = options.asyncChunks ? new Set<string>() : getAsyncCss(bundle as Record<string, BundleChunkInfo | BundleAssetInfo>)
        const skipped: string[] = []

        for (const [fileName, output] of Object.entries(bundle)) {
          if (output.type !== 'asset' || !fileName.endsWith('.css'))
            continue
          if (asyncCss.has(fileName)) {
            skipped.push(fileName)
            continue
          }
          assets[fileName] = typeof output.source === 'string' ? output.source : new TextDecoder().decode(output.source)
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

        options.onResult(result, skipped.sort())
      },
    },
  }
}
