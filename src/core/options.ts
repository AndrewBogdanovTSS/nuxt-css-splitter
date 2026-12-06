import type { LayerSplitOptions, MediaSplitOptions, SplitOptions } from './types'

export const DEFAULT_MIN_SIZE = 100

export function getDefaultMediaOptions(): MediaSplitOptions {
  return {
    enabled: true,
    strategy: 'js',
    overrides: [{ match: 'print', strategy: 'link' }],
    include: [],
    exclude: [],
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
  minSize?: number
  media?: boolean | Partial<MediaSplitOptions>
  layers?: boolean | Partial<LayerSplitOptions>
}

/** Resolves user options: `media: false` / `layers: true` shorthands, defaults, arrays replaced (not merged). */
export function resolveSplitOptions(user: UserSplitOptions = {}): SplitOptions {
  const media = typeof user.media === 'boolean' ? { enabled: user.media } : (user.media ?? {})
  const layers = typeof user.layers === 'boolean' ? { enabled: user.layers } : (user.layers ?? {})

  const mediaDefaults = getDefaultMediaOptions()
  const layerDefaults = getDefaultLayerOptions()

  return {
    minSize: user.minSize ?? DEFAULT_MIN_SIZE,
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
    },
  }
}
