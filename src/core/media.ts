import type { MediaMatcher, MediaSplitOptions, MediaStrategy } from './types'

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

export function getMediaStrategy(query: string, options: MediaSplitOptions): MediaStrategy {
  return options.overrides.find(o => matchesMedia(query, o.match))?.strategy ?? options.strategy
}
