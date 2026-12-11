import { formatConflict } from './cascade'
import { getLayerGroup } from './layers'
import { getPartFileName } from './naming'
import { byteLength } from './size'
import { splitCss } from './split'
import type { AutoReason, ForcedPart, KeptPart, ManifestPart, ReorderedPair, SplitManifest, SplitOptions } from './types'

export interface ProcessedFileReport {
  file: string
  originalSize: number
  transformedSize: number
  /** Sizes are UTF-8 bytes. */
  parts: Array<{ file: string, size: number, layer?: string, media?: string, strategy: string, renderBlocking?: true, preload?: true, merged?: true, auto?: AutoReason, interleavedWith?: string[], chunk?: [number, number] }>
  warnings: string[]
  /** Cascade conflicts, formatted. */
  conflicts: string[]
  /** Parts left in the source because they are smaller than `minSize` (sizes in `sizeUnit`). */
  kept: KeptPart[]
  /** Parts smaller than `minSize` extracted anyway to keep the cascade order (sizes in `sizeUnit`). */
  forced: ForcedPart[]
  /** `orderCheck: 'selector'`: pairs the `'property'` check would have kept in order, now loaded the other way round. */
  reordered: ReorderedPair[]
  /** Named cascade layers of the source in order, with the group (file) they are extracted to. */
  layers: Array<{ name: string, group?: string }>
}

export interface ProcessResult {
  /** Source files whose content changed (bundle file name → new content). */
  updated: Record<string, string>
  /** New files (bundle file name → content). Parts with equal content share a file. */
  emitted: Record<string, string>
  manifest: SplitManifest
  report: ProcessedFileReport[]
}

export interface ProcessOptions extends SplitOptions {
  /**
   * Directory of the assets inside the bundle (`_nuxt` for the default `buildAssetsDir`).
   * Manifest entries are relative to it.
   */
  assetsDir: string
}

function relativeTo(dir: string, fileName: string): string {
  const prefix = dir.replace(/^\/+|\/+$/g, '')
  if (prefix && fileName.startsWith(`${prefix}/`))
    return fileName.slice(prefix.length + 1)
  return fileName
}

/**
 * Splits every CSS asset of a client bundle.
 * File names are bundle-relative and always use forward slashes.
 */
export function processCssAssets(assets: Record<string, string>, options: ProcessOptions): ProcessResult {
  const result: ProcessResult = { updated: {}, emitted: {}, manifest: {}, report: [] }

  for (const fileName of Object.keys(assets).sort()) {
    const source = assets[fileName]!
    const split = splitCss(source, options)
    const layers = split.layerOrder.map((name) => {
      const group = getLayerGroup(name, options.layers)
      return group === undefined ? { name } : { name, group }
    })

    if (split.parts.length === 0) {
      if (split.warnings.length > 0 || split.kept.length > 0)
        result.report.push({ file: fileName, originalSize: byteLength(source), transformedSize: byteLength(source), parts: [], warnings: split.warnings, conflicts: [], kept: split.kept, forced: split.forced, reordered: split.reordered, layers })
      continue
    }

    const entries: ManifestPart[] = []
    const fileReport: ProcessedFileReport = {
      file: fileName,
      originalSize: byteLength(source),
      transformedSize: byteLength(split.css),
      parts: [],
      warnings: split.warnings,
      conflicts: split.conflicts.map(formatConflict),
      kept: split.kept,
      forced: split.forced,
      reordered: split.reordered,
      layers,
    }

    for (const part of split.parts) {
      const partFileName = getPartFileName(fileName, part)
      result.emitted[partFileName] = part.css

      entries.push({
        file: relativeTo(options.assetsDir, partFileName),
        strategy: part.strategy,
        ...(part.media ? { media: part.media } : {}),
        ...(part.layer ? { layer: part.layer } : {}),
        ...(part.renderBlocking ? { renderBlocking: true as const } : {}),
        ...(part.preload ? { preload: true as const } : {}),
      })

      fileReport.parts.push({
        file: partFileName,
        size: byteLength(part.css),
        strategy: part.strategy,
        ...(part.media ? { media: part.media } : {}),
        ...(part.layer ? { layer: part.layer } : {}),
        ...(part.renderBlocking ? { renderBlocking: true as const } : {}),
        ...(part.preload ? { preload: true as const } : {}),
        ...(part.merged ? { merged: true as const } : {}),
        ...(part.auto ? { auto: part.auto } : {}),
        ...(part.interleavedWith ? { interleavedWith: part.interleavedWith } : {}),
        ...(part.chunk ? { chunk: part.chunk } : {}),
      })
    }

    result.updated[fileName] = split.css
    result.manifest[relativeTo(options.assetsDir, fileName)] = entries
    result.report.push(fileReport)
  }

  return result
}
