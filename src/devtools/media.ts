/**
 * A small media query evaluator for the DevTools tab: it answers "does this query match a
 * viewport of this width?" without a browser, for the viewport slider.
 *
 * It follows Media Queries 4 (`and` / `or` / `not`, `min-` / `max-` prefixes, range syntax) with a
 * three-valued logic: a feature it does not know makes the result `undefined` unless the rest of
 * the query decides it.
 */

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
/** `rem` / `em` in media queries are relative to the initial font size. */
const FONT_SIZE = 16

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

type Value = { kind: 'number', value: number } | { kind: 'length', px: number } | { kind: 'ident', value: string } | { kind: 'ratio', value: number } | { kind: 'resolution', dppx: number }

type Node
  = | { type: 'and' | 'or', nodes: Node[] }
    | { type: 'not', node: Node }
    | { type: 'media-type', value: string }
    | { type: 'feature', name: string, value?: Value }
    | { type: 'range', name: string, comparisons: Array<{ op: string, value: Value }> }
    | { type: 'unknown' }

type Ternary = boolean | undefined

/** Splits on commas that are not inside parentheses. */
function splitList(query: string): string[] {
  const list: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < query.length; i++) {
    const char = query[i]
    if (char === '(')
      depth++
    else if (char === ')')
      depth--
    else if (char === ',' && depth === 0) {
      list.push(query.slice(start, i))
      start = i + 1
    }
  }
  list.push(query.slice(start))
  return list.map(q => q.trim())
}

function parseValue(raw: string): Value | undefined {
  const text = raw.trim().toLowerCase()
  const ratio = text.match(/^(\d+(?:\.\d+)?|\.\d+)\s*\/\s*(\d+(?:\.\d+)?|\.\d+)$/)
  if (ratio)
    return { kind: 'ratio', value: Number(ratio[1]) / Number(ratio[2]) }
  const dimension = text.match(/^(-?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?)([a-z%]*)$/)
  if (dimension) {
    const value = Number(dimension[1])
    switch (dimension[2]) {
      case '':
        return { kind: 'number', value }
      case 'px':
        return { kind: 'length', px: value }
      case 'em':
      case 'rem':
        return { kind: 'length', px: value * FONT_SIZE }
      case 'pt':
        return { kind: 'length', px: value * 96 / 72 }
      case 'pc':
        return { kind: 'length', px: value * 16 }
      case 'in':
        return { kind: 'length', px: value * 96 }
      case 'cm':
        return { kind: 'length', px: value * 96 / 2.54 }
      case 'mm':
        return { kind: 'length', px: value * 96 / 25.4 }
      case 'q':
        return { kind: 'length', px: value * 96 / 101.6 }
      case 'dppx':
      case 'x':
        return { kind: 'resolution', dppx: value }
      case 'dpi':
        return { kind: 'resolution', dppx: value / 96 }
      case 'dpcm':
        return { kind: 'resolution', dppx: value * 2.54 / 96 }
      default:
        return undefined
    }
  }
  if (/^[a-z-]+$/.test(text))
    return { kind: 'ident', value: text }
  return undefined
}

/** Content of the parentheses that start at `start`, and the index after the closing one. */
function readParens(text: string, start: number): [content: string, end: number] | undefined {
  let depth = 0
  for (let i = start; i < text.length; i++) {
    if (text[i] === '(')
      depth++
    else if (text[i] === ')' && --depth === 0)
      return [text.slice(start + 1, i), i + 1]
  }
  return undefined
}

function parseFeature(content: string): Node {
  const text = content.trim()
  // `(width >= 600px)`, `(600px <= width < 900px)`, `(400px > width)`
  const range = text.split(/\s*(<=|>=|[<>=])\s*/)
  if (range.length === 3 || range.length === 5) {
    const tokens = range.map(t => t.trim())
    const nameIndex = tokens.findIndex((t, i) => i % 2 === 0 && parseValue(t)?.kind === 'ident')
    if (nameIndex === -1)
      return { type: 'unknown' }
    const name = tokens[nameIndex]!.toLowerCase()
    const comparisons: Array<{ op: string, value: Value }> = []
    const flip: Record<string, string> = { '<': '>', '>': '<', '<=': '>=', '>=': '<=', '=': '=' }
    for (let i = 0; i < tokens.length; i += 2) {
      if (i === nameIndex)
        continue
      const value = parseValue(tokens[i]!)
      if (!value)
        return { type: 'unknown' }
      // Normalized to `name op value`.
      comparisons.push(i < nameIndex ? { op: flip[tokens[i + 1]!]!, value } : { op: tokens[i - 1]!, value })
    }
    return { type: 'range', name, comparisons }
  }

  const colon = text.indexOf(':')
  if (colon === -1)
    return /^[a-z-]+$/i.test(text) ? { type: 'feature', name: text.toLowerCase() } : { type: 'unknown' }
  const value = parseValue(text.slice(colon + 1))
  const name = text.slice(0, colon).trim().toLowerCase()
  if (!value)
    return { type: 'unknown' }
  const prefix = name.match(/^(min|max)-(.+)$/)
  if (prefix)
    return { type: 'range', name: prefix[2]!, comparisons: [{ op: prefix[1] === 'min' ? '>=' : '<=', value }] }
  return { type: 'feature', name, value }
}

/** `<condition>`: `(a) and (b)`, `(a) or (b)`, `not (a)`, nested parentheses. */
function parseCondition(text: string): Node {
  let rest = text.trim()
  const notMatch = rest.match(/^not\s+/i)
  if (notMatch)
    return { type: 'not', node: parseCondition(rest.slice(notMatch[0].length)) }

  const nodes: Node[] = []
  let combinator: 'and' | 'or' | undefined
  while (rest) {
    if (rest[0] !== '(')
      return { type: 'unknown' }
    const parens = readParens(rest, 0)
    if (!parens)
      return { type: 'unknown' }
    const [content, end] = parens
    const inner = content.trim()
    nodes.push(inner.startsWith('(') || /^not\s/i.test(inner) ? parseCondition(inner) : parseFeature(inner))
    rest = rest.slice(end).trim()
    if (!rest)
      break
    const word = rest.match(/^(and|or)\s*/i)
    if (!word)
      return { type: 'unknown' }
    const next = word[1]!.toLowerCase() as 'and' | 'or'
    if (combinator && combinator !== next)
      return { type: 'unknown' }
    combinator = next
    rest = rest.slice(word[0].length)
  }
  return nodes.length === 1 ? nodes[0]! : { type: combinator ?? 'and', nodes }
}

/** One query of a list: `[not|only] type [and <condition>]` or `<condition>`. */
function parseQuery(query: string): Node {
  const text = query.trim()
  if (!text)
    return { type: 'media-type', value: 'all' }
  const typed = text.match(/^(?:(not|only)\s+)?([a-z-]+)(?:\s+and\s+(\S[\s\S]*))?$/i)
  if (typed && !/^not$/i.test(typed[2]!)) {
    const type: Node = { type: 'media-type', value: typed[2]!.toLowerCase() }
    const node: Node = typed[3] ? { type: 'and', nodes: [type, parseCondition(typed[3])] } : type
    return typed[1]?.toLowerCase() === 'not' ? { type: 'not', node } : node
  }
  return parseCondition(text)
}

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

function evaluateNode(node: Node, env: MediaEnv): Ternary {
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
