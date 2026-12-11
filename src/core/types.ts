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

/**
 * Strategy of media parts: `js`, `link`, or `auto`, which picks per part from its CSS:
 * - a part whose rules all apply on interaction only (every selector has `:hover`,
 *   `:focus-visible` or `:active`) goes on `js`: it cannot change the first paint;
 * - any other part goes on `js` with `renderBlocking`, so it is applied before the first paint.
 */
export type MediaStrategy = Extract<LoadStrategy, 'js' | 'link'> | 'auto'

/** Why the `auto` strategy picked the strategy of a part. */
export type AutoReason = 'interaction-only' | 'layout'
export type LayerStrategy = Extract<LoadStrategy, 'blocking' | 'async' | 'idle'>

export type MediaMatcher = string | RegExp | ((query: string) => boolean)

/** How a part of the `js` strategy is loaded (see `MediaSplitOptions.renderBlocking` / `preload`). */
export interface JsLoadFlags {
  /**
   * Hold the first paint until the part is loaded, when it matches while the page is loading
   * (`blocking="render"` on the link the loader inserts). Only used by the `js` strategy.
   */
  renderBlocking?: boolean
  /**
   * Render `<link rel="preload" as="style" media="...">` for the part in the server HTML,
   * so a matching part starts downloading while the HTML is parsed. Only used by the `js` strategy.
   */
  preload?: boolean
}

/** A strategy override for media queries that match `match`. */
export interface MediaOverride extends JsLoadFlags {
  match: MediaMatcher
  /** Strategy of the matching parts. @default `media.strategy` */
  strategy?: MediaStrategy
}

/** Load strategy of a media part with its `js` flags (set only when `true`). `auto` is resolved per part by the split. */
export interface MediaLoad {
  strategy: MediaStrategy
  renderBlocking?: true
  preload?: true
}

/**
 * Which declarations of two parts depend on each other (the later part has to load after
 * the earlier one):
 * - `'property'`: same property family, cascade layer and importance (selectors are not compared);
 * - `'selector'`: the same, and the same selector. Not safe: different classes of one element
 *   (`md:px-4` in a shortcut, `<lg:px-8` as a utility) can still override each other.
 *
 * In both modes, declarations under `@media` queries that can never match together do not depend
 * on each other.
 */
export type OrderCheck = 'property' | 'selector'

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
   * Per-query overrides, checked in order against the normalized query
   * (a string matches when the query contains it). The first match wins; the fields it does not
   * set (`strategy`, `renderBlocking`, `preload`) fall back to the values of `media`.
   * @default [{ match: 'print', strategy: 'link' }]
   */
  overrides: MediaOverride[]
  /**
   * Parts of the `js` strategy that match while the page is loading hold the first paint
   * until they are loaded, like a `<link>` in the server HTML (`blocking="render"`).
   * Later inserts (resize, rotation, lazy chunks) never block. Browsers without `blocking`
   * support apply the part after the first paint, as without this option.
   * @default false
   */
  renderBlocking: boolean
  /**
   * Render `<link rel="preload" as="style" media="...">` for every part of the `js` strategy
   * in the server HTML, so a matching part starts downloading while the HTML is parsed.
   * The browser only fetches the parts whose media matches.
   * @default false
   */
  preload: boolean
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
   *
   * - `true`: only parts that load at the same screen widths (with a mouse and on a touch screen,
   *   light and dark, and in print) are merged, such as `(min-width: 768px)` and `(min-width: 48em)`,
   *   so no device downloads more than without merging. Parts that match at no width of a regular
   *   screen (`forced-colors: active`, `prefers-reduced-motion: reduce`) are merged with each other.
   *   A part whose query uses a feature the module does not know is not merged.
   * - `'strategy'`: parts are merged whatever devices they match: `(min-width: 640px)` and
   *   `(min-width: 768px)` become one part, which a 700px screen downloads in full. Fewer requests,
   *   more bytes; `(max-width: 1440px)` and `(hover: hover)` can end up in a part every device loads.
   * @default false
   */
  mergeSmall: boolean | 'strategy'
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
  /** Which declarations keep two parts in order, see {@link OrderCheck}. @default 'property' */
  orderCheck?: OrderCheck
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
  /** `js` parts: hold the first paint when they match while the page is loading. */
  renderBlocking?: true
  /** `js` parts: preloaded from the server HTML. */
  preload?: true
  /** Made of several small media parts (`media.mergeSmall`). */
  merged?: true
  /** `auto` strategy: why the strategy was picked. */
  auto?: AutoReason
  /**
   * Segments `#2`, `#3`, ...: the parts the segment was cut from its previous segment for (they
   * come between the two in the source and have to load between them), as labels (`@media (a)`).
   */
  interleavedWith?: string[]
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
  /** Parts smaller than `minSize` that are extracted anyway, to keep the cascade order. */
  forced: ForcedPart[]
  /**
   * `orderCheck: 'selector'` only: pairs of parts that the `'property'` check would have kept in
   * source order, and that are now loaded the other way round (`earlier` loads after `later`).
   * Labels such as `@media (a)`; a part that stays in the source loads before every extracted part.
   */
  reordered: ReorderedPair[]
}

/** A part smaller than its `minSize` that is extracted to keep the cascade order. */
export interface ForcedPart extends KeptPart {
  /**
   * The extracted parts it used to override (labels such as `@media (width>=768px)`): staying in
   * the source, it would load before them.
   */
  by: string[]
}

/** See `SplitResult.reordered`. */
export interface ReorderedPair {
  earlier: string
  later: string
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
  /** `js` parts: hold the first paint when they match while the page is loading. */
  renderBlocking?: true
  /** `js` parts: preloaded from the server HTML. */
  preload?: true
}

/**
 * Relations between source CSS files and their split files.
 * Keys are file names relative to `buildAssetsDir` (always with forward slashes).
 */
export type SplitManifest = Record<string, ManifestPart[]>
