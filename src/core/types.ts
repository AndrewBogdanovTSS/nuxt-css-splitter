import type { CascadeConflict } from './cascade'

/**
 * How a split file is loaded in the browser.
 *
 * - `js`: the loader inserts the file only when `matchMedia(query)` matches (and on later `change`).
 * - `link`: `<link rel="stylesheet" media="query">`, the browser decides (non-blocking for non-matching media).
 * - `blocking`: a plain `<link rel="stylesheet">` next to the source file.
 * - `async`: the loader inserts the file right away, without blocking rendering.
 * - `idle`: the loader inserts the file in `requestIdleCallback` (falls back to `load`).
 */
export type LoadStrategy = 'js' | 'link' | 'blocking' | 'async' | 'idle'

export type MediaStrategy = Extract<LoadStrategy, 'js' | 'link'>
export type LayerStrategy = Extract<LoadStrategy, 'blocking' | 'async' | 'idle'>

export type MediaMatcher = string | RegExp | ((query: string) => boolean)

/** What a size limit is measured in. */
export type SizeUnit = 'bytes' | 'gzip'

/** A part as size limit functions see it. */
export interface PartInfo {
  /** Layer group (file) name, for layer parts. */
  layer?: string
  /** Media query (a comma-separated list for merged parts). */
  media?: string
  /** Whether the part is made of several small media parts (`media.mergeSmall`). */
  merged?: boolean
}

/**
 * A size limit: a number for every part, or a function that returns the limit of a part
 * (`undefined` falls back to the `media` / `layers` limit, then to the default).
 */
export type SizeLimit = number | ((part: PartInfo) => number | undefined)

export interface MediaSplitOptions {
  /** @default true */
  enabled: boolean
  /** Default load strategy of media files. @default 'js' */
  strategy: MediaStrategy
  /**
   * Per-query strategy overrides, checked in order against the normalized query
   * (a string matches when the query contains it).
   * @default [{ match: 'print', strategy: 'link' }]
   */
  overrides: Array<{ match: MediaMatcher, strategy: MediaStrategy }>
  /** Only queries matching one of these are extracted. Empty = all. */
  include: MediaMatcher[]
  /** Queries matching one of these are never extracted. */
  exclude: MediaMatcher[]
  /** `minSize` of media parts (overrides the top-level number). */
  minSize?: number
  /** `maxSize` of media parts (overrides the top-level number). */
  maxSize?: number
  /**
   * Media parts smaller than `minSize` are merged into one part per source file (and layer group,
   * and load strategy) instead of staying in the source. The merged part is loaded when any of its
   * queries matches; every rule keeps its own `@media` wrapper, so it only applies when its own
   * query matches. When the merged part is still smaller than `minSize`, it stays in the source.
   * @default false
   */
  mergeSmall: boolean
}

export interface LayerSplitOptions {
  /** @default false */
  enabled: boolean
  /**
   * Which cascade layers are extracted:
   * - `'all'`: every named top-level layer gets its own file;
   * - `string[]`: the listed layers (a name also selects its sub-layers, `base` selects `base.reset`);
   * - `Record<file, layers[]>`: several layers grouped in one file.
   * @default 'all'
   */
  split: 'all' | string[] | Record<string, string[]>
  /** Default load strategy of layer files. @default 'blocking' */
  strategy: LayerStrategy
  /** Per-group strategy. */
  strategies: Record<string, LayerStrategy>
  /** Split media queries inside extracted layers into `layer × media` files. @default true */
  combineWithMedia: boolean
  /** `minSize` of layer parts, `layer × media` parts included (overrides the top-level number). */
  minSize?: number
  /** `maxSize` of layer parts, `layer × media` parts included (overrides the top-level number). */
  maxSize?: number
}

export interface SplitOptions {
  /** Parts smaller than this stay in the source file. @default 1024 */
  minSize: SizeLimit
  /** Parts bigger than this are split into several files, loaded one after another. @default Infinity */
  maxSize: SizeLimit
  /**
   * Unit of `minSize` / `maxSize`: UTF-8 `bytes` of the part file (wrappers included),
   * or its `gzip` size. @default 'bytes'
   */
  sizeUnit: SizeUnit
  /** Look for declarations whose winner changes because of the split. @default true */
  cascadeCheck?: boolean
  media: MediaSplitOptions
  layers: LayerSplitOptions
}

/** A piece of CSS moved out of a source file. */
export interface SplitPart {
  /**
   * Stable key of the part inside its source: `<layer group>|<media query>`, with `#2`, `#3`, ...
   * for the next segments of a part that had to be loaded both before and after another part.
   */
  key: string
  layer?: string
  media?: string
  strategy: LoadStrategy
  css: string
  /** `[index, count]` (1-based) when a part bigger than `maxSize` was split into several files. */
  chunk?: [index: number, count: number]
}

export interface SplitResult {
  /** Source CSS without the extracted parts. */
  css: string
  /** Extracted parts, in the order they have to be loaded in (see `orderParts`). */
  parts: SplitPart[]
  /** Named cascade layers of the source, in order of first appearance. */
  layerOrder: string[]
  /** Non-fatal findings (skipped anonymous layers, etc). */
  warnings: string[]
  /** Declarations whose winner changes because of the split. */
  conflicts: CascadeConflict[]
  /** Parts that could be extracted but stay in the source because they are smaller than `minSize`. */
  kept: KeptPart[]
}

/** A part left in its source file because it is smaller than its `minSize`. */
export interface KeptPart {
  layer?: string
  media?: string
  /** Strategy the part would have been loaded with. */
  strategy: LoadStrategy
  /** Size of the part file it would have been, in `sizeUnit`. */
  size: number
  /** The `minSize` it was compared with, in `sizeUnit`. */
  minSize: number
}

/** One split file as it is described in the manifest. */
export interface ManifestPart {
  /** File name, relative to `buildAssetsDir`. */
  file: string
  strategy: LoadStrategy
  media?: string
  layer?: string
}

/**
 * Relations between source CSS files and their split files.
 * Keys are file names relative to `buildAssetsDir` (always with forward slashes).
 */
export type SplitManifest = Record<string, ManifestPart[]>
