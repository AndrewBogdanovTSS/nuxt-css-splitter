import { gzipSync } from 'node:zlib'

import { processCssAssets } from '../core/process'
import type { ProcessOptions, ProcessResult } from '../core/process'
import { byteLength } from '../core/size'
import type { AutoReason, ForcedPart, KeptPart, LoadStrategy, ReorderedPair, SizeUnit, SplitOptions } from '../core/types'
import { getMediaMatch } from './media'
import type { MediaMatch } from './media'

/** Version of the JSON the DevTools page reads: bumped when its shape changes. */
export const REPORT_VERSION = 1

export interface DevtoolsPart {
  file: string
  /** UTF-8 bytes. */
  size: number
  /** gzip bytes. */
  gzip: number
  layer?: string
  media?: string
  strategy: LoadStrategy
  /** `js` parts: hold the first paint when they match while the page is loading. */
  renderBlocking?: true
  /** `js` parts: preloaded from the server HTML. */
  preload?: true
  /** Made of several small media parts (`media.mergeSmall`). */
  merged?: true
  /** `auto` strategy: why the strategy was picked. */
  auto?: AutoReason
  /** Segments `#2`, `#3`, ...: the parts that come between it and its previous segment in the source. */
  interleavedWith?: string[]
  chunk?: [number, number]
  /** Widths at which `media` matches, per media type and color scheme. */
  match?: MediaMatch
  /** `media` uses a feature the DevTools evaluator does not know: the browser decides. */
  unknownMedia?: boolean
}

export interface DevtoolsFile {
  file: string
  /** CSS of a chunk loaded on demand (page, layout, lazy component). */
  async: boolean
  /** Preview only: the dev modules whose CSS makes this file, in order. */
  inputs?: string[]
  /** Size before the split (UTF-8 bytes / gzip bytes). */
  originalSize: number
  originalGzip: number
  /** Size of what stays in the file after the split. */
  transformedSize: number
  transformedGzip: number
  parts: DevtoolsPart[]
  /** Parts left in the file because of `minSize` (sizes in `sizeUnit`). */
  kept: KeptPart[]
  /** Parts smaller than `minSize` moved anyway to keep the cascade order (sizes in `sizeUnit`). */
  forced?: ForcedPart[]
  /** `orderCheck: 'selector'`: pairs the `'property'` check would have kept in order. */
  reordered?: ReorderedPair[]
  layers: Array<{ name: string, group?: string }>
  warnings: string[]
  conflicts: string[]
}

export interface DevtoolsReport {
  version: typeof REPORT_VERSION
  kind: 'preview' | 'build'
  /** ISO date. */
  date: string
  sizeUnit: SizeUnit
  /** Preview only: how the CSS was minified before it was measured. */
  minifier?: string
  /** The resolved split options, made JSON-safe (functions and RegExps as strings). */
  options: unknown
  asyncChunks: boolean
  files: DevtoolsFile[]
  /** CSS files that are not split (async chunks with `asyncChunks: false`), with their size. */
  skipped: Array<{ file: string, size: number, gzip: number }>
  /** Preview only: CSS that could not be collected. */
  errors: string[]
}

export function gzipSize(css: string): number {
  return gzipSync(css, { level: 9 }).length
}

/** The options as JSON: functions and RegExps as strings, `Infinity` as `"Infinity"`. */
export function serializeOptions(options: SplitOptions): unknown {
  return JSON.parse(JSON.stringify(options, (_key, value: unknown) => {
    if (typeof value === 'function')
      return `[function ${value.name || 'anonymous'}]`
    if (value instanceof RegExp)
      return String(value)
    if (value === Number.POSITIVE_INFINITY)
      return 'Infinity'
    return value
  }))
}

export interface ReportContext {
  kind: DevtoolsReport['kind']
  options: SplitOptions
  asyncChunks: boolean
  /** Every source file given to `processCssAssets` (bundle file name → CSS). */
  sources: Record<string, string>
  /** Async CSS files that were not split (bundle file name → CSS). */
  skipped?: Record<string, string>
  /** Bundle file names of async CSS files that were split. */
  async?: Set<string>
  inputs?: Record<string, string[]>
  minifier?: string
  errors?: string[]
  date?: Date
}

/**
 * Turns the result of `processCssAssets` into the report the DevTools tab shows: gzip sizes,
 * every source file (split or not) and the viewport widths at which each part is loaded.
 */
export function createDevtoolsReport(result: ProcessResult, context: ReportContext): DevtoolsReport {
  const byFile = new Map(result.report.map(file => [file.file, file]))
  const files: DevtoolsFile[] = Object.keys(context.sources).sort().map((file) => {
    const source = context.sources[file]!
    const report = byFile.get(file)
    const transformed = result.updated[file] ?? source
    return {
      file,
      async: context.async?.has(file) ?? false,
      ...(context.inputs?.[file] ? { inputs: context.inputs[file] } : {}),
      originalSize: byteLength(source),
      originalGzip: gzipSize(source),
      transformedSize: byteLength(transformed),
      transformedGzip: gzipSize(transformed),
      parts: (report?.parts ?? []).map((part) => {
        const css = result.emitted[part.file] ?? ''
        const media = part.media ? getMediaMatch(part.media) : undefined
        return {
          ...part,
          gzip: gzipSize(css),
          strategy: part.strategy as LoadStrategy,
          ...(media ? { match: media.match } : {}),
          ...(media?.unknown ? { unknownMedia: true } : {}),
        }
      }),
      kept: report?.kept ?? [],
      forced: report?.forced ?? [],
      reordered: report?.reordered ?? [],
      layers: report?.layers ?? [],
      warnings: report?.warnings ?? [],
      conflicts: report?.conflicts ?? [],
    }
  })

  return {
    version: REPORT_VERSION,
    kind: context.kind,
    date: (context.date ?? new Date()).toISOString(),
    sizeUnit: context.options.sizeUnit,
    ...(context.minifier ? { minifier: context.minifier } : {}),
    options: serializeOptions(context.options),
    asyncChunks: context.asyncChunks,
    files,
    skipped: Object.entries(context.skipped ?? {})
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([file, css]) => ({ file, size: byteLength(css), gzip: gzipSize(css) })),
    errors: context.errors ?? [],
  }
}

/** A CSS file of the preview, as the dev server collected it. */
export interface PreviewSource {
  /** Name of the file it stands for, e.g. `_nuxt/entry.css`. */
  file: string
  css: string
  /** CSS of a chunk loaded on demand (page, layout, lazy component). */
  async?: boolean
  /** The dev modules the CSS comes from. */
  inputs?: string[]
}

export interface PreviewOptions extends ProcessOptions {
  asyncChunks: boolean
  /** Minifies a file before the split, as the production build does. */
  minify?: (css: string, file: string) => string | Promise<string>
  minifier?: string
  errors?: string[]
  date?: Date
}

/**
 * Runs dev CSS through the same split as the production build and reports the result.
 * Sizes are estimates: dev CSS is not chunked the way production CSS is.
 */
export async function previewCss(sources: PreviewSource[], options: PreviewOptions): Promise<DevtoolsReport> {
  const { minify, minifier, errors = [], date, asyncChunks, ...processOptions } = options
  const assets: Record<string, string> = {}
  const skipped: Record<string, string> = {}
  const inputs: Record<string, string[]> = {}
  const async = new Set<string>()

  for (const source of sources) {
    let css = source.css
    if (minify) {
      try {
        css = await minify(css, source.file)
      }
      catch (error) {
        errors.push(`${source.file}: not minified, ${(error as Error).message.split('\n')[0]}`)
      }
    }
    if (source.async && !asyncChunks) {
      skipped[source.file] = css
      continue
    }
    assets[source.file] = css
    if (source.async)
      async.add(source.file)
    if (source.inputs)
      inputs[source.file] = source.inputs
  }

  const result = processCssAssets(assets, processOptions)
  return createDevtoolsReport(result, {
    kind: 'preview',
    options: processOptions,
    asyncChunks,
    sources: assets,
    skipped,
    async,
    inputs,
    ...(minifier ? { minifier } : {}),
    errors,
    ...(date ? { date } : {}),
  })
}
