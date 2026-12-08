import { addVitePlugin, defineNuxtModule } from 'nuxt/kit'

export type CssKind = 'entry' | 'media' | 'layer' | 'async'

export interface CssFile {
  file: string
  /** UTF-8 bytes. */
  size: number
  kind: CssKind
  media?: string
  layer?: string
}

/**
 * Writes `css-stats.json` next to the CSS assets: every CSS file of the client build, after
 * nuxt-css-splitter has split them, with its size. The playground shows which ones the browser
 * downloaded without having to download the others. Listed after nuxt-css-splitter in `modules`,
 * so its `generateBundle` runs after the split.
 */
export default defineNuxtModule({
  meta: { name: 'playground-css-stats' },
  setup(_options, nuxt) {
    if (nuxt.options.dev)
      return
    const assetsDir = nuxt.options.app.buildAssetsDir.replace(/^\/+|\/+$/g, '')

    addVitePlugin({
      name: 'playground-css-stats',
      enforce: 'post',
      apply: 'build',
      generateBundle: {
        order: 'post',
        handler(_outputOptions, bundle) {
          const files: CssFile[] = []
          for (const [fileName, output] of Object.entries(bundle)) {
            if (output.type !== 'asset' || !fileName.endsWith('.css'))
              continue
            const css = typeof output.source === 'string' ? output.source : new TextDecoder().decode(output.source)
            const file = fileName.split('/').pop()!
            // Nuxt names the app CSS `entry.[hash].css`, the module names its parts after their source.
            const kind: CssKind = /^entry\.[^.]+\.css$/.test(file)
              ? 'entry'
              : file.startsWith('layer.') ? 'layer' : file.startsWith('entry.') ? 'media' : 'async'
            files.push({
              file,
              size: new TextEncoder().encode(css).length,
              kind,
              ...(kind === 'media' ? { media: css.match(/@media ?([^{]+)\{/)?.[1]?.trim() } : {}),
              ...(kind === 'layer' ? { layer: file.split('.')[1] } : {}),
            })
          }
          files.sort((a, b) => a.file.localeCompare(b.file, 'en', { numeric: true }))
          this.emitFile({ type: 'asset', fileName: `${assetsDir}/css-stats.json`, source: JSON.stringify(files) })
        },
      },
    }, { server: false, dev: false })
  },
})
