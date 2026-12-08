/** The parts of a bundle output this module reads (Rollup / Rolldown `OutputChunk`). */
export interface BundleChunkInfo {
  type: 'chunk'
  isEntry: boolean
  imports: string[]
  viteMetadata?: { importedCss: Set<string> }
}

export interface BundleAssetInfo {
  type: 'asset'
}

/**
 * CSS files that are only imported by chunks loaded on demand (pages, layouts, lazy components):
 * files no entry chunk imports, directly or through its static imports.
 * A CSS file no chunk imports is not async.
 */
export function getAsyncCss(bundle: Record<string, BundleChunkInfo | BundleAssetInfo>): Set<string> {
  const initial = new Set<string>()
  const stack = Object.entries(bundle).filter(([, output]) => output.type === 'chunk' && output.isEntry).map(([fileName]) => fileName)
  while (stack.length > 0) {
    const fileName = stack.pop()!
    const output = bundle[fileName]
    if (initial.has(fileName) || output?.type !== 'chunk')
      continue
    initial.add(fileName)
    stack.push(...output.imports)
  }

  const initialCss = new Set<string>()
  const css = new Set<string>()
  for (const [fileName, output] of Object.entries(bundle)) {
    if (output.type !== 'chunk')
      continue
    for (const file of output.viteMetadata?.importedCss ?? [])
      (initial.has(fileName) ? initialCss : css).add(file)
  }

  for (const file of initialCss)
    css.delete(file)
  return css
}
