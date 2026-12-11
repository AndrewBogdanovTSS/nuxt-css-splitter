/**
 * Media query parsing (Media Queries 4: `and` / `or` / `not`, `min-` / `max-` prefixes, range
 * syntax), shared by the split (which parts can apply together, {@link mayOverlap}) and the
 * DevTools evaluator.
 */

/** `rem` / `em` in media queries are relative to the initial font size. */
const FONT_SIZE = 16

/** A feature value. `relative`: an `em` / `rem` length, converted at the initial 16px font size. */
export type Value = { kind: 'number', value: number } | { kind: 'length', px: number, relative?: true } | { kind: 'ident', value: string } | { kind: 'ratio', value: number } | { kind: 'resolution', dppx: number }

/** A parsed query (`unknown`: syntax the parser does not understand). */
export type Node
  = | { type: 'and' | 'or', nodes: Node[] }
    | { type: 'not', node: Node }
    | { type: 'media-type', value: string }
    | { type: 'feature', name: string, value?: Value }
    | { type: 'range', name: string, comparisons: Array<{ op: string, value: Value }> }
    | { type: 'unknown' }

/** Splits on commas that are not inside parentheses. */
export function splitList(query: string): string[] {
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

export function parseValue(raw: string): Value | undefined {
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
        return { kind: 'length', px: value * FONT_SIZE, relative: true }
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
export function readParens(text: string, start: number): [content: string, end: number] | undefined {
  let depth = 0
  for (let i = start; i < text.length; i++) {
    if (text[i] === '(')
      depth++
    else if (text[i] === ')' && --depth === 0)
      return [text.slice(start + 1, i), i + 1]
  }
  return undefined
}

export function parseFeature(content: string): Node {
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
export function parseCondition(text: string): Node {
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
export function parseQuery(query: string): Node {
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

/** Values a range feature can take: `[min, max]`, each bound included or not. */
interface Interval {
  min: number
  minIncluded: boolean
  max: number
  maxIncluded: boolean
}

/**
 * A set of environments, as a box: a media type, an interval per range axis, allowed values per
 * discrete feature. A missing axis or feature is unbounded.
 */
interface Box {
  type?: 'screen' | 'print'
  /** `width:px`, `width:em`, `height:px`, `height:em`. */
  ranges: Record<string, Interval>
  values: Record<string, string[]>
}

const TOP: Box = { ranges: {}, values: {} }

/** Discrete features with their possible values. */
const DISCRETE: Record<string, string[]> = {
  'hover': ['none', 'hover'],
  'any-hover': ['none', 'hover'],
  'pointer': ['none', 'coarse', 'fine'],
  'any-pointer': ['none', 'coarse', 'fine'],
  'prefers-color-scheme': ['light', 'dark'],
  'prefers-reduced-motion': ['no-preference', 'reduce'],
  'forced-colors': ['none', 'active'],
  'orientation': ['portrait', 'landscape'],
}

const RANGE_AXES = new Set(['width', 'height'])

/** At most this many boxes per query; beyond, the query is treated as unbounded. */
const MAX_BOXES = 256

function intersectIntervals(a: Interval, b: Interval): Interval | undefined {
  const min = a.min > b.min ? a : a.min < b.min ? b : { min: a.min, minIncluded: a.minIncluded && b.minIncluded }
  const max = a.max < b.max ? a : a.max > b.max ? b : { max: a.max, maxIncluded: a.maxIncluded && b.maxIncluded }
  const interval = { min: min.min, minIncluded: min.minIncluded, max: max.max, maxIncluded: max.maxIncluded }
  if (interval.min > interval.max || (interval.min === interval.max && !(interval.minIncluded && interval.maxIncluded)))
    return undefined
  return interval
}

function intersectBoxes(a: Box, b: Box): Box | undefined {
  if (a.type && b.type && a.type !== b.type)
    return undefined
  const ranges = { ...a.ranges }
  for (const [axis, interval] of Object.entries(b.ranges)) {
    const both = ranges[axis] ? intersectIntervals(ranges[axis], interval) : interval
    if (!both)
      return undefined
    ranges[axis] = both
  }
  const values = { ...a.values }
  for (const [name, allowed] of Object.entries(b.values)) {
    const both = values[name] ? values[name].filter(value => allowed.includes(value)) : allowed
    if (both.length === 0)
      return undefined
    values[name] = both
  }
  return { ...(a.type || b.type ? { type: a.type ?? b.type } : {}), ranges, values }
}

/** Boxes in both lists (`undefined` past {@link MAX_BOXES}). */
function intersectLists(a: Box[], b: Box[]): Box[] | undefined {
  const boxes: Box[] = []
  for (const x of a) {
    for (const y of b) {
      const box = intersectBoxes(x, y)
      if (box)
        boxes.push(box)
      if (boxes.length > MAX_BOXES)
        return undefined
    }
  }
  return boxes
}

/** Interval of `name op value`, `undefined` for a value that is not a length. */
function comparisonRange(op: string, value: Value): [axis: string, interval: Interval] | undefined {
  const length = value.kind === 'length' ? value : value.kind === 'number' && value.value === 0 ? { px: 0 } : undefined
  if (!length)
    return undefined
  const unit = 'relative' in length && length.relative ? 'em' : 'px'
  const v = length.px
  const all: Interval = { min: Number.NEGATIVE_INFINITY, minIncluded: false, max: Number.POSITIVE_INFINITY, maxIncluded: false }
  switch (op) {
    case '<': return [unit, { ...all, max: v, maxIncluded: false }]
    case '<=': return [unit, { ...all, max: v, maxIncluded: true }]
    case '>': return [unit, { ...all, min: v, minIncluded: false }]
    case '>=': return [unit, { ...all, min: v, minIncluded: true }]
    default: return [unit, { min: v, minIncluded: true, max: v, maxIncluded: true }]
  }
}

/** Over-approximation of the environments a query matches, as a union of boxes. */
function nodeBoxes(node: Node): Box[] {
  switch (node.type) {
    case 'media-type':
      return node.value === 'screen' || node.value === 'print' ? [{ ...TOP, type: node.value }] : [TOP]
    case 'feature': {
      const domain = DISCRETE[node.name]
      if (domain) {
        if (!node.value)
          return [{ ...TOP, values: { [node.name]: domain.filter(value => value !== 'none' && value !== 'no-preference') } }]
        if (node.value.kind === 'ident' && domain.includes(node.value.value))
          return [{ ...TOP, values: { [node.name]: [node.value.value] } }]
        return [TOP]
      }
      if (RANGE_AXES.has(node.name) && node.value)
        return nodeBoxes({ type: 'range', name: node.name, comparisons: [{ op: '=', value: node.value }] })
      return [TOP]
    }
    case 'range': {
      if (!RANGE_AXES.has(node.name))
        return [TOP]
      const ranges: Record<string, Interval> = {}
      for (const { op, value } of node.comparisons) {
        const range = comparisonRange(op, value)
        if (!range)
          return [TOP]
        const axis = `${node.name}:${range[0]}`
        const interval = ranges[axis] ? intersectIntervals(ranges[axis], range[1]) : range[1]
        if (!interval)
          return []
        ranges[axis] = interval
      }
      return [{ ...TOP, ranges }]
    }
    case 'and':
      return node.nodes.reduce<Box[] | undefined>((boxes, child) => boxes && intersectLists(boxes, nodeBoxes(child)), [TOP]) ?? [TOP]
    case 'or':
      return node.nodes.flatMap(nodeBoxes)
    // `not` would need the complement: unbounded, like syntax the parser does not know.
    default:
      return [TOP]
  }
}

const boxCache = new Map<string, Box[]>()
const overlapCache = new Map<string, boolean>()

/** Boxes of every query of the list `conditions` at once (nested `@media`). */
function conditionBoxes(conditions: string[]): Box[] {
  const id = conditions.join('\n')
  let boxes = boxCache.get(id)
  if (!boxes) {
    boxes = conditions.reduce<Box[] | undefined>(
      (acc, query) => acc && intersectLists(acc, splitList(query).flatMap(item => nodeBoxes(parseQuery(item)))),
      [TOP],
    ) ?? [TOP]
    if (boxCache.size > 10_000)
      boxCache.clear()
    boxCache.set(id, boxes)
  }
  return boxes
}

/**
 * Whether two media query lists can match in the same environment. An array is a chain of
 * nested `@media` (all must match).
 *
 * The answer is `true` whenever it is not certain: each query is over-approximated as a union of
 * boxes (media type, width / height intervals, discrete features such as `hover` or `pointer`),
 * and a feature it does not know, `not`, or a parse failure leaves that part unbounded.
 * Widths in `em` / `rem` are compared with each other only, since the font size can change.
 * Features are treated as independent (`print` with `hover: hover` is a possible environment).
 */
export function mayOverlap(a: string | string[], b: string | string[]): boolean {
  const left = typeof a === 'string' ? [a] : a
  const right = typeof b === 'string' ? [b] : b
  if (left.length === 0 || right.length === 0)
    return true
  const id = `${left.join('\n')}\0${right.join('\n')}`
  let overlap = overlapCache.get(id)
  if (overlap === undefined) {
    const x = conditionBoxes(left)
    const y = conditionBoxes(right)
    overlap = x.some(p => y.some(q => intersectBoxes(p, q) !== undefined))
    if (overlapCache.size > 10_000)
      overlapCache.clear()
    overlapCache.set(id, overlap)
  }
  return overlap
}
