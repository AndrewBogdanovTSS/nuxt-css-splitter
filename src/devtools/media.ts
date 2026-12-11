/**
 * A small media query evaluator for the DevTools tab: it answers "does this query match a
 * viewport of this width?" without a browser, for the viewport slider.
 *
 * It follows Media Queries 4 (`and` / `or` / `not`, `min-` / `max-` prefixes, range syntax) with a
 * three-valued logic: a feature it does not know makes the result `undefined` unless the rest of
 * the query decides it.
 */

import { parseQuery, parseValue, splitList } from '../core/media-query'
import type { Value, Node as QueryNode } from '../core/media-query'

export type MediaType = 'screen' | 'print'
export type ColorScheme = 'light' | 'dark'

export interface MediaEnv {
  /** Viewport width in CSS pixels. */
  width: number
  /** Viewport height in CSS pixels. */
  height: number
  type: MediaType
  colorScheme: ColorScheme
  /**
   * Primary pointer of a screen: `fine` (mouse: `hover: hover`, `pointer: fine`) or
   * `coarse` (touch: `hover: none`, `pointer: coarse`). @default 'fine'
   */
  pointer?: 'fine' | 'coarse'
}

/** Viewport height assumed by the slider (it only moves the width). */
export const DEFAULT_HEIGHT = 900
/** Inclusive ranges of integer widths, `null` for no upper bound. */
export type WidthRanges = Array<[from: number, to: number | null]>

/**
 * Widths at which a query matches, per media type and color scheme (`screen-light`, ...),
 * with a mouse; `screen-light-touch` / `screen-dark-touch` on a touch screen.
 */
export type MediaMatch = Record<`${MediaType}-${ColorScheme}`, WidthRanges> & Partial<Record<`screen-${ColorScheme}-touch`, WidthRanges>>

export const MEDIA_ENVS: Array<Pick<MediaEnv, 'type' | 'colorScheme'>> = [
  { type: 'screen', colorScheme: 'light' },
  { type: 'screen', colorScheme: 'dark' },
  { type: 'print', colorScheme: 'light' },
  { type: 'print', colorScheme: 'dark' },
]

type Ternary = boolean | undefined

function compare(actual: number, op: string, expected: number): boolean {
  switch (op) {
    case '<': return actual < expected
    case '<=': return actual <= expected
    case '>': return actual > expected
    case '>=': return actual >= expected
    default: return Math.abs(actual - expected) < 1e-6
  }
}

/** Numeric value of a range feature in the environment, and the unit its values must have. */
function rangeFeature(name: string, env: MediaEnv): [number, Value['kind']] | undefined {
  switch (name) {
    case 'width':
    case 'device-width':
      return [env.width, 'length']
    case 'height':
    case 'device-height':
      return [env.height, 'length']
    case 'aspect-ratio':
    case 'device-aspect-ratio':
      return [env.width / env.height, 'ratio']
    case 'resolution':
      return [1, 'resolution']
    case 'color':
      return [8, 'number']
    case 'color-index':
    case 'monochrome':
    case 'grid':
      return [0, 'number']
    default:
      return undefined
  }
}

/** Value of a discrete feature in the environment (`undefined`: not known). */
function discreteFeature(name: string, env: MediaEnv): string | undefined {
  const print = env.type === 'print'
  switch (name) {
    case 'orientation':
      return env.height >= env.width ? 'portrait' : 'landscape'
    case 'prefers-color-scheme':
      return env.colorScheme
    case 'prefers-reduced-motion':
    case 'prefers-reduced-transparency':
    case 'prefers-reduced-data':
    case 'prefers-contrast':
      return 'no-preference'
    case 'hover':
    case 'any-hover':
      return print || env.pointer === 'coarse' ? 'none' : 'hover'
    case 'pointer':
    case 'any-pointer':
      return print ? 'none' : (env.pointer ?? 'fine')
    case 'forced-colors':
    case 'inverted-colors':
      return 'none'
    case 'scripting':
      return 'enabled'
    case 'display-mode':
      return 'browser'
    case 'update':
      return print ? 'none' : 'fast'
    case 'overflow-block':
      return print ? 'paged' : 'scroll'
    case 'overflow-inline':
      return 'scroll'
    case 'color-gamut':
      return 'srgb'
    case 'dynamic-range':
    case 'video-dynamic-range':
      return 'standard'
    default:
      return undefined
  }
}

function toNumber(value: Value, kind: Value['kind']): number | undefined {
  if (kind === 'length')
    return value.kind === 'length' ? value.px : value.kind === 'number' && value.value === 0 ? 0 : undefined
  if (kind === 'ratio')
    return value.kind === 'ratio' ? value.value : value.kind === 'number' ? value.value : undefined
  if (kind === 'resolution')
    return value.kind === 'resolution' ? value.dppx : undefined
  return value.kind === 'number' ? value.value : undefined
}

function evaluateNode(node: QueryNode, env: MediaEnv): Ternary {
  switch (node.type) {
    case 'unknown':
      return undefined
    case 'media-type':
      if (node.value === 'all')
        return true
      if (node.value === 'screen' || node.value === 'print')
        return node.value === env.type
      // Deprecated types (`tv`, `handheld`, ...) never match.
      return false
    case 'not': {
      const value = evaluateNode(node.node, env)
      return value === undefined ? undefined : !value
    }
    case 'and':
    case 'or': {
      let unknown = false
      for (const child of node.nodes) {
        const value = evaluateNode(child, env)
        if (value === undefined)
          unknown = true
        else if (value === (node.type === 'or'))
          return value
      }
      return unknown ? undefined : node.type === 'and'
    }
    case 'range': {
      const feature = rangeFeature(node.name, env)
      if (!feature)
        return undefined
      for (const { op, value } of node.comparisons) {
        const expected = toNumber(value, feature[1])
        if (expected === undefined)
          return undefined
        if (!compare(feature[0], op, expected))
          return false
      }
      return true
    }
    case 'feature': {
      const range = rangeFeature(node.name, env)
      if (range) {
        if (!node.value)
          return range[0] !== 0
        const expected = toNumber(node.value, range[1])
        return expected === undefined ? undefined : compare(range[0], '=', expected)
      }
      const actual = discreteFeature(node.name, env)
      if (actual === undefined)
        return undefined
      if (!node.value)
        return actual !== 'none' && actual !== 'no-preference'
      return node.value.kind === 'ident' ? node.value.value === actual : undefined
    }
  }
}

/**
 * Whether a media query list matches the environment: `true`, `false`, or `undefined` when it
 * depends on a feature the evaluator does not know.
 */
export function evaluateMedia(query: string, env: MediaEnv): boolean | undefined {
  let unknown = false
  for (const item of splitList(query)) {
    const value = evaluateNode(parseQuery(item), env)
    if (value === true)
      return true
    if (value === undefined)
      unknown = true
  }
  return unknown ? undefined : false
}

/** Widths (in px) where the result of the query can change. */
function widthThresholds(query: string, height: number): number[] {
  const values: number[] = [height]
  for (const match of query.matchAll(/(\d*\.?\d+)\s*(px|r?em|pt|pc|in|cm|mm|q)?\s*(?:\/\s*(\d*\.?\d+))?/gi)) {
    const [, number, unit, denominator] = match
    if (denominator)
      values.push(Number(number) / Number(denominator) * height)
    else if (unit)
      values.push((parseValue(`${number}${unit}`) as { px: number } | undefined)?.px ?? 0)
  }
  return values
}

/**
 * Integer widths at which the query matches, as inclusive ranges (`[[768, null]]` for
 * `(min-width: 768px)`), and whether the result depends on an unknown feature at some width.
 */
export function getWidthRanges(query: string, env: Omit<MediaEnv, 'width'>): { ranges: WidthRanges, unknown: boolean } {
  const candidates = new Set<number>([0])
  for (const value of widthThresholds(query, env.height)) {
    for (const width of [Math.floor(value) - 1, Math.floor(value), Math.ceil(value), Math.ceil(value) + 1]) {
      if (width >= 0)
        candidates.add(width)
    }
  }
  const widths = [...candidates].sort((a, b) => a - b)

  const ranges: WidthRanges = []
  let unknown = false
  widths.forEach((width, index) => {
    const value = evaluateMedia(query, { ...env, width })
    if (value === undefined)
      unknown = true
    if (value !== true)
      return
    const to = index < widths.length - 1 ? widths[index + 1]! - 1 : null
    const last = ranges.at(-1)
    if (last && last[1] === width - 1)
      last[1] = to
    else
      ranges.push([width, to])
  })
  return { ranges, unknown }
}

/** Width ranges of a query in each media type and color scheme. */
export function getMediaMatch(query: string, height = DEFAULT_HEIGHT): { match: MediaMatch, unknown: boolean } {
  let unknown = false
  const match = {} as MediaMatch
  for (const { type, colorScheme } of MEDIA_ENVS) {
    const result = getWidthRanges(query, { type, colorScheme, height })
    match[`${type}-${colorScheme}`] = result.ranges
    unknown ||= result.unknown
    if (type === 'screen') {
      const touch = getWidthRanges(query, { type, colorScheme, height, pointer: 'coarse' })
      match[`screen-${colorScheme}-touch`] = touch.ranges
      unknown ||= touch.unknown
    }
  }
  return { match, unknown }
}
