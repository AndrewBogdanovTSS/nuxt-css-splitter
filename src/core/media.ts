import type { MediaLoad, MediaMatcher, MediaSplitOptions } from './types'

/** Collapses whitespace so that equal queries written differently share one key. */
export function normalizeMediaQuery(params: string): string {
  return params
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s*:\s*/g, ': ')
    .trim()
}

export function matchesMedia(query: string, matcher: MediaMatcher): boolean {
  if (typeof matcher === 'string')
    return query.includes(matcher)
  if (matcher instanceof RegExp)
    return matcher.test(query)
  return matcher(query)
}

export function isMediaSelected(query: string, options: MediaSplitOptions): boolean {
  if (!options.enabled)
    return false
  if (options.exclude.some(m => matchesMedia(query, m)))
    return false
  if (options.include.length > 0)
    return options.include.some(m => matchesMedia(query, m))
  return true
}

/**
 * Load strategy of a media query: the first matching override, its missing fields taken from
 * `media`. `renderBlocking` / `preload` are only set for the `js` strategy, `preload` for `auto` too
 * (`auto` decides `renderBlocking` per part).
 */
export function getMediaLoad(query: string, options: MediaSplitOptions): MediaLoad {
  const override = options.overrides.find(o => matchesMedia(query, o.match))
  const strategy = override?.strategy ?? options.strategy
  const preload = (override?.preload ?? options.preload) ? { preload: true as const } : {}
  if (strategy === 'auto')
    return { strategy, ...preload }
  if (strategy !== 'js')
    return { strategy }
  return {
    strategy,
    ...((override?.renderBlocking ?? options.renderBlocking) ? { renderBlocking: true as const } : {}),
    ...preload,
  }
}
