import type { LayerSplitOptions, MediaSplitOptions, OrderCheck, PartInfo, SizeLimit, SizeUnit, SplitOptions } from './types'

export const DEFAULT_MIN_SIZE = 1024

export function getDefaultMediaOptions(): MediaSplitOptions {
  return {
    enabled: true,
    strategy: 'js',
    overrides: [{ match: 'print', strategy: 'link' }],
    include: [],
    exclude: [],
    mergeSmall: false,
    renderBlocking: false,
    preload: false,
  }
}

export function getDefaultLayerOptions(): LayerSplitOptions {
  return {
    enabled: false,
    split: 'all',
    strategy: 'blocking',
    strategies: {},
    combineWithMedia: true,
  }
}

export interface UserSplitOptions {
  /**
   * Parts smaller than this stay in the source file (or are merged, see `media.mergeSmall`).
   * `media.minSize` / `layers.minSize` override the number for their parts.
   * Measured on the minified part file, in `sizeUnit`.
   * @default 1024
   */
  minSize?: SizeLimit
  /**
   * Parts bigger than this are split into several files, loaded one after another.
   * `media.maxSize` / `layers.maxSize` override the number for their parts.
   * @default Infinity
   */
  maxSize?: SizeLimit
  /** Unit of `minSize` / `maxSize`: UTF-8 bytes of the part file, or its gzip size. @default 'bytes' */
  sizeUnit?: SizeUnit
  /**
   * Which declarations keep two parts in load order (and make a part smaller than `minSize` move
   * to a file anyway, see the report):
   * - `'property'`: same property family, cascade layer and importance, whatever the selector;
   * - `'selector'`: the same rules, plus the same selector. Fewer, bigger parts, but not safe:
   *   different classes of one element can override each other across media queries and layers.
   *
   * Pairs under media queries that can never match together (`(width<768px)` / `(width>=768px)`)
   * never depend on each other.
   * @default 'property'
   */
  orderCheck?: OrderCheck
  media?: boolean | Partial<MediaSplitOptions>
  /** `true` splits every layer; `string[]` is a shorthand for `{ split: [...] }`. */
  layers?: boolean | string[] | Partial<LayerSplitOptions>
}

/** Resolves user options: `media: false` / `layers: true` / `layers: [...]` shorthands, defaults, arrays replaced (not merged). */
export function resolveSplitOptions(user: UserSplitOptions = {}): SplitOptions {
  const media = typeof user.media === 'boolean' ? { enabled: user.media } : (user.media ?? {})
  const layers: Partial<LayerSplitOptions> = typeof user.layers === 'boolean'
    ? { enabled: user.layers }
    : Array.isArray(user.layers)
      ? { split: user.layers }
      : (user.layers ?? {})

  const mediaDefaults = getDefaultMediaOptions()
  const layerDefaults = getDefaultLayerOptions()

  return {
    minSize: user.minSize ?? DEFAULT_MIN_SIZE,
    maxSize: user.maxSize ?? Number.POSITIVE_INFINITY,
    sizeUnit: user.sizeUnit ?? 'bytes',
    orderCheck: user.orderCheck ?? 'property',
    media: {
      ...mediaDefaults,
      ...media,
      overrides: media.overrides ?? mediaDefaults.overrides,
      include: media.include ?? mediaDefaults.include,
      exclude: media.exclude ?? mediaDefaults.exclude,
    },
    layers: {
      // An object given without `enabled` means "enable with these settings".
      enabled: layers.enabled ?? (typeof user.layers === 'object' ? true : layerDefaults.enabled),
      split: layers.split ?? layerDefaults.split,
      strategy: layers.strategy ?? layerDefaults.strategy,
      strategies: layers.strategies ?? layerDefaults.strategies,
      combineWithMedia: layers.combineWithMedia ?? layerDefaults.combineWithMedia,
      ...(layers.minSize !== undefined ? { minSize: layers.minSize } : {}),
      ...(layers.maxSize !== undefined ? { maxSize: layers.maxSize } : {}),
    },
  }
}

/**
 * Size limit of a part: the top-level function (when it returns a number), else the limit of
 * the part's axis (`layers` for layer parts, `media` otherwise), else the top-level number.
 * A limit of `0` or less disables `maxSize`.
 */
export function getSizeLimit(kind: 'minSize' | 'maxSize', part: PartInfo, options: SplitOptions): number {
  const top = options[kind]
  if (typeof top === 'function') {
    const value = top(part)
    if (value !== undefined)
      return normalizeLimit(kind, value)
  }
  const axis = part.layer !== undefined ? options.layers[kind] : options.media[kind]
  if (axis !== undefined)
    return normalizeLimit(kind, axis)
  if (typeof top === 'number')
    return normalizeLimit(kind, top)
  return kind === 'minSize' ? DEFAULT_MIN_SIZE : Number.POSITIVE_INFINITY
}

function normalizeLimit(kind: 'minSize' | 'maxSize', value: number): number {
  if (kind === 'maxSize' && !(value > 0))
    return Number.POSITIVE_INFINITY
  return value
}
