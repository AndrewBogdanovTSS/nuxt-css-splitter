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
}

export interface SplitOptions {
  /** Parts smaller than this many bytes stay in the source file. @default 100 */
  minSize: number
  /** Look for declarations whose winner changes because of the split. @default true */
  cascadeCheck?: boolean
  media: MediaSplitOptions
  layers: LayerSplitOptions
}

/** A piece of CSS moved out of a source file. */
export interface SplitPart {
  /** Stable key of the part inside its source: `<layer group>|<media query>`. */
  key: string
  layer?: string
  media?: string
  strategy: LoadStrategy
  css: string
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
