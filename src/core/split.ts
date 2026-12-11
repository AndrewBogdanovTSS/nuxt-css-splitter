import postcss from 'postcss'
import type { AtRule, ChildNode, Container, Root, Rule } from 'postcss'

import { findCascadeConflicts } from './cascade'
import { collectLayerOrder, getLayerBlockName, getLayerGroup, getLayerOrderHazard } from './layers'
import { orderParts, partDependencies, splitCycles } from './order'
import { getMediaMatch } from '../devtools/media'
import { getMediaLoad, isMediaSelected, normalizeMediaQuery } from './media'
import { getSizeLimit } from './options'
import { byteLength, measureSize } from './size'
import type { AutoReason, ForcedPart, KeptPart, LoadStrategy, PartInfo, ReorderedPair, SizeUnit, SplitOptions, SplitPart, SplitResult } from './types'

const BASE_KEY = '|'
const CONDITIONAL_AT_RULES = new Set(['media', 'supports', 'container', 'scope', 'when', 'else'])
const STAY_AT_RULES = new Set(['charset', 'import', 'namespace'])

interface Context {
  /** Containers from the root down to the parent of the current node. */
  ancestors: Container[]
  /**
   * Full name of the enclosing cascade layer:
   * `undefined` outside of layers, `null` inside an anonymous layer.
   */
  layer: string | null | undefined
  /** Extraction group of the enclosing layer. */
  layerGroup?: string
  /**
   * Query of the outermost enclosing `@media`:
   * `undefined` when there is none, `null` when it is not selected for extraction.
   */
  media: string | null | undefined
}

interface Leaf {
  node: ChildNode
  ancestors: Container[]
  key: string
  size: number
}

interface Features {
  media: boolean
  layer: boolean
  anonymousLayer: boolean
}

function isLayerBlock(node: ChildNode): node is AtRule {
  return node.type === 'atrule' && node.name.toLowerCase() === 'layer' && !!node.nodes
}

function isMediaBlock(node: ChildNode): node is AtRule {
  return node.type === 'atrule' && node.name.toLowerCase() === 'media' && !!node.nodes
}

/** Which split boundaries are inside each container (single post-order pass). */
function collectFeatures(root: Root): WeakMap<Container, Features> {
  const map = new WeakMap<Container, Features>()

  const visit = (container: Container): Features => {
    const features: Features = { media: false, layer: false, anonymousLayer: false }
    container.each((child) => {
      if (child.type !== 'atrule' && child.type !== 'rule')
        return
      if (isMediaBlock(child))
        features.media = true
      if (isLayerBlock(child)) {
        features.layer = true
        if (getLayerBlockName(child) === null)
          features.anonymousLayer = true
      }
      if (child.nodes) {
        const nested = visit(child)
        features.media ||= nested.media
        features.layer ||= nested.layer
        features.anonymousLayer ||= nested.anonymousLayer
      }
    })
    map.set(container, features)
    return features
  }

  visit(root)
  return map
}

function getKey(ctx: Context, options: SplitOptions): string {
  if (ctx.layer === null)
    return BASE_KEY

  const media = typeof ctx.media === 'string' ? ctx.media : ''

  if (ctx.layerGroup !== undefined)
    return `${ctx.layerGroup}|${options.layers.combineWithMedia ? media : ''}`

  return `|${media}`
}

function parseKey(key: string): { layer?: string, media?: string } {
  const index = key.indexOf('|')
  const layer = key.slice(0, index)
  const media = key.slice(index + 1)
  return {
    ...(layer ? { layer } : {}),
    ...(media ? { media } : {}),
  }
}

/** Load strategy of a part, with the `js` flags of media parts. */
interface PartLoad {
  strategy: LoadStrategy
  renderBlocking?: true
  preload?: true
  auto?: AutoReason
}

type PartState = PartInfo & PartLoad

function getLoad(key: string, leaves: Leaf[], options: SplitOptions): PartLoad {
  const { layer, media } = parseKey(key)
  if (!media)
    return { strategy: options.layers.strategies[layer!] ?? options.layers.strategy }
  const { strategy, ...flags } = getMediaLoad(media, options.media)
  if (strategy !== 'auto')
    return { strategy, ...flags }
  return isInteractionOnly(leaves)
    ? { strategy: 'js', ...flags, auto: 'interaction-only' }
    : { strategy: 'js', renderBlocking: true, ...flags, auto: 'layout' }
}

/** `:hover`, `:focus-visible`, `:active` (not in an escaped class name such as `.hover\:x`). */
const INTERACTION = /(?<!\\):(?:hover|focus-visible|active)(?![\w-])/i

/** Whether a selector only matches on interaction: `:not(:hover)` matches without one. */
function isInteractionSelector(selector: string): boolean {
  return INTERACTION.test(selector.replace(/:not\([^()]*(?:\([^()]*\)[^()]*)*\)/gi, ''))
}

function isInteractionRule(rule: Rule): boolean {
  return rule.selectors.every(isInteractionSelector)
}

/**
 * Whether every declaration of the leaves is in a rule that only applies on interaction (every
 * selector has `:hover`, `:focus-visible` or `:active`): such a part cannot change the first paint.
 * `@font-face`, `@keyframes` and other at-rules that are not conditional make it `false`.
 */
function isInteractionOnly(leaves: Leaf[]): boolean {
  let declarations = 0
  const visit = (node: ChildNode, interactive: boolean): boolean => {
    switch (node.type) {
      case 'decl':
        declarations++
        return interactive
      case 'rule': {
        const inner = interactive || isInteractionRule(node)
        return node.nodes.every(child => visit(child, inner))
      }
      case 'atrule': {
        const name = node.name.toLowerCase()
        if (name !== 'layer' && !CONDITIONAL_AT_RULES.has(name))
          return false
        return (node.nodes ?? []).every(child => visit(child, interactive))
      }
      default:
        return true
    }
  }
  const result = leaves.every(leaf => visit(leaf.node, leaf.ancestors.some(a => a.type === 'rule' && isInteractionRule(a as Rule))))
  return result && declarations > 0
}

/** `renderBlocking` / `preload` of a part, only the ones that are set. */
function loadFlags(load: PartLoad): Pick<PartLoad, 'renderBlocking' | 'preload'> {
  return {
    ...(load.renderBlocking ? { renderBlocking: true as const } : {}),
    ...(load.preload ? { preload: true as const } : {}),
  }
}

/**
 * Splits a stylesheet into the part that stays in place and the parts that are moved
 * into dedicated files (by media query and/or cascade layer).
 *
 * Every moved node keeps its full chain of wrappers (`@layer`, `@supports`, `@media`,
 * nesting selectors, ...), so a part behaves exactly as it did in the source file when it is
 * loaded right after it. When the stylesheet uses named cascade layers, their order is
 * declared at the top of the source, so moving layered content never changes the layer order.
 */
export function splitCss(source: string, options: SplitOptions): SplitResult {
  const root = postcss.parse(source)
  const warnings: string[] = []
  const features = collectFeatures(root)
  const rootFeatures = features.get(root)!

  const wantsMedia = options.media.enabled && rootFeatures.media
  const wantsLayers = options.layers.enabled && rootFeatures.layer

  const layerOrder = rootFeatures.layer ? collectLayerOrder(root) : []
  // Layered content is only moved when the layer order can be declared at the top of the source.
  const layerHazard = rootFeatures.layer ? getLayerOrderHazard(root) : undefined
  if (layerHazard && (wantsLayers || wantsMedia))
    warnings.push(`Layered content is not moved: ${layerHazard}.`)

  if (!wantsMedia && !wantsLayers)
    return { css: source, parts: [], layerOrder, warnings, conflicts: [], kept: [], forced: [], reordered: [] }

  const check = options.orderCheck ?? 'property'
  /** Segment key (`key#2`) → key of its part, filled by `splitCycles`. */
  const segments = new Map<string, string>()
  const leaves: Leaf[] = []

  const enters = (node: ChildNode, ctx: Context): Context => {
    if (node.type !== 'atrule')
      return ctx

    const name = node.name.toLowerCase()

    if (name === 'layer' && node.nodes) {
      const own = getLayerBlockName(node)
      const layer = own === null || ctx.layer === null
        ? null
        : ctx.layer ? `${ctx.layer}.${own}` : own

      return {
        ...ctx,
        layer,
        // The most specific selector wins: `base.reset` can have another group than `base`.
        layerGroup: layer ? getLayerGroup(layer, options.layers) : ctx.layerGroup,
      }
    }

    if (name === 'media' && ctx.media === undefined) {
      const query = normalizeMediaQuery(node.params)
      return {
        ...ctx,
        media: isMediaSelected(query, options.media) ? query : null,
      }
    }

    return ctx
  }

  /** Whether a node has to be descended into, because something inside can get another key. */
  const mustDescend = (node: ChildNode, ctx: Context): boolean => {
    if (!('nodes' in node) || !node.nodes || ctx.layer === null)
      return false
    const f = features.get(node)
    if (!f)
      return false
    if (f.anonymousLayer || (layerHazard && f.layer))
      return true
    if (wantsMedia && f.media && ctx.media === undefined)
      return true
    if (wantsLayers && f.layer && ctx.layerGroup === undefined)
      return true
    if (wantsLayers && f.layer && ctx.layer && groupChanges(node as Container, ctx.layer, ctx.layerGroup!))
      return true
    return false
  }

  /** Whether a layer nested in `container` (inside the layer `layer`) belongs to another group than `group`. */
  const groupChanges = (container: Container, layer: string, group: string): boolean => container.some((child) => {
    if (child.type !== 'atrule' && child.type !== 'rule')
      return false
    if (isLayerBlock(child)) {
      const own = getLayerBlockName(child)
      if (own === null)
        return false
      const full = `${layer}.${own}`
      return getLayerGroup(full, options.layers) !== group || groupChanges(child, full, group)
    }
    return !!child.nodes && groupChanges(child, layer, group)
  })

  const walk = (container: Container, ctx: Context) => {
    container.each((node) => {
      if (node.type === 'atrule') {
        const name = node.name.toLowerCase()
        // Never moved: they have to stay at the top of the source / they define the layer order.
        if (STAY_AT_RULES.has(name) || (name === 'layer' && !node.nodes))
          return
      }

      const nodeCtx = enters(node, ctx)

      if (layerHazard && nodeCtx.layer !== undefined)
        return

      if (mustDescend(node, nodeCtx)) {
        walk(node as Container, { ...nodeCtx, ancestors: [...ctx.ancestors, node as Container] })
        return
      }

      const key = getKey(nodeCtx, options)
      if (key === BASE_KEY) {
        if (nodeCtx.layer === null && ctx.layer !== null && wantsMedia && features.get(node as Container)?.media)
          warnings.push('Media queries inside an anonymous cascade layer are not extracted.')
        return
      }

      leaves.push({ node, ancestors: ctx.ancestors, key, size: byteLength(node.toString()) })
    })
  }

  walk(root, { ancestors: [], layer: undefined, media: undefined })

  // Decide which parts are big enough, measuring the files they would be.
  const infos = new Map<string, PartState>()
  const leavesByKey = new Map<string, Leaf[]>()
  for (const leaf of leaves) {
    let list = leavesByKey.get(leaf.key)
    if (!list) {
      list = []
      leavesByKey.set(leaf.key, list)
    }
    list.push(leaf)
  }
  for (const [key, list] of leavesByKey)
    infos.set(key, { ...parseKey(key), ...getLoad(key, list, options) })

  const builtCss = new Map<string, string>()
  const extracted = new Set<string>()
  const small: string[] = []
  const smallSizes = new Map<string, { size: number, minSize: number }>()
  for (const [key, list] of leavesByKey) {
    const css = buildPart(list).toString().trim()
    builtCss.set(key, css)
    const size = measureSize(css, options.sizeUnit)
    const minSize = getSizeLimit('minSize', publicInfo(infos.get(key)!), options)
    if (size >= minSize) {
      extracted.add(key)
    }
    else {
      small.push(key)
      smallSizes.set(key, { size, minSize })
    }
  }

  if (options.media.mergeSmall)
    mergeSmallParts(small)

  const forcedBy = extractOverriddenParts()

  const smallPart = (key: string): KeptPart => {
    const { strategy, layer, media } = infos.get(key)!
    return { ...(layer ? { layer } : {}), ...(media ? { media } : {}), strategy, ...smallSizes.get(key)! }
  }
  // Small parts that were neither merged nor extracted to keep the cascade.
  const kept: KeptPart[] = small
    .filter(key => !extracted.has(key) && leavesByKey.get(key)![0]!.key === key)
    .map(smallPart)
  // Small parts extracted to keep the cascade.
  const forced: ForcedPart[] = [...forcedBy].map(([key, by]) => ({ ...smallPart(key), by: by.map(label) }))

  if (extracted.size === 0)
    return { css: source, parts: [], layerOrder, warnings, conflicts: [], kept, forced, reordered: [] }

  const movedLeaves = leaves.filter(leaf => extracted.has(leaf.key))
  for (const [segment, part] of splitCycles(movedLeaves, check))
    segments.set(segment, part)
  if (segments.size > 0) {
    // Parts cut into segments: rebuild every segment, the first one keeps the key of the part.
    const cut = new Set(segments.values())
    const regrouped = new Map<string, Leaf[]>()
    for (const leaf of movedLeaves) {
      if (cut.has(segments.get(leaf.key) ?? leaf.key))
        regrouped.set(leaf.key, [...(regrouped.get(leaf.key) ?? []), leaf])
    }
    for (const [key, list] of regrouped) {
      infos.set(key, infos.get(segments.get(key) ?? key)!)
      leavesByKey.set(key, list)
      builtCss.set(key, buildPart(list).toString().trim())
    }
  }
  const interleaved = segments.size > 0 ? interleavedParts(segments) : new Map<string, string[]>()
  const movedKeys = new Map<ChildNode, string>(movedLeaves.map(leaf => [leaf.node, leaf.key]))
  const partOrder = orderParts(movedLeaves, check)
  const reordered = check === 'selector' ? reorderedPairs(partOrder) : []
  const conflicts = options.cascadeCheck === false ? [] : findCascadeConflicts(root, node => movedKeys.get(node), partOrder)

  // Remove the moved nodes from the source.
  const touched = new Set<Container>()
  let movesLayeredContent = false

  for (const leaf of movedLeaves) {
    for (const ancestor of leaf.ancestors) {
      touched.add(ancestor)
      if (isLayerBlock(ancestor as unknown as ChildNode))
        movesLayeredContent = true
    }
    if (isLayerBlock(leaf.node) || (leaf.node.type !== 'decl' && features.get(leaf.node as Container)?.layer))
      movesLayeredContent = true
    leaf.node.remove()
  }

  // Remove wrappers that became empty (deepest first).
  ;[...touched]
    .reverse()
    .forEach((container) => {
      if (container.nodes?.length === 0 && 'remove' in container)
        (container as unknown as ChildNode).remove()
    })

  if (movesLayeredContent && layerOrder.length > 0)
    prependLayerOrder(root, layerOrder)

  fixStatementSemicolons([root, ...touched])

  const parts: SplitPart[] = []
  for (const key of partOrder) {
    const info = infos.get(key)!
    const base = { key, ...(info.layer ? { layer: info.layer } : {}), ...(info.media ? { media: info.media } : {}), strategy: info.strategy, ...loadFlags(info), ...(info.merged ? { merged: true as const } : {}), ...(info.auto ? { auto: info.auto } : {}), ...(interleaved.has(key) ? { interleavedWith: interleaved.get(key)! } : {}) }
    const css = builtCss.get(key)!
    const maxSize = getSizeLimit('maxSize', publicInfo(infos.get(key)!), options)
    const chunks = measureSize(css, options.sizeUnit) > maxSize
      ? chunkLeaves(leavesByKey.get(key)!, css, maxSize, options.sizeUnit)
      : [css]
    chunks.forEach((chunk, index) => parts.push({
      ...base,
      css: chunk,
      ...(chunks.length > 1 ? { chunk: [index + 1, chunks.length] as [number, number] } : {}),
    }))
  }

  return { css: root.toString(), parts, layerOrder, warnings: [...new Set(warnings)], conflicts, kept, forced, reordered }

  /** `@layer base × @media (a)`, with `#2` for segments. */
  function label(key: string): string {
    const info = infos.get(key)
    if (!info)
      return 'the source file'
    const segment = segments.has(key) ? ` ${key.slice(key.lastIndexOf('#'))}` : ''
    return [info.layer && `@layer ${info.layer}`, info.media && `@media ${info.media}`].filter(Boolean).join(' × ') + segment
  }

  /**
   * For each segment `#2`, `#3`, ...: the parts that keep it apart from the previous segment of its
   * part (they load after the previous segment and before this one).
   */
  function interleavedParts(segmentParts: Map<string, string>): Map<string, string[]> {
    const { after } = partDependencies(movedLeaves, check)
    const reaches = (from: string, to: string): boolean => {
      const seen = new Set<string>()
      const stack = [from]
      while (stack.length > 0) {
        const key = stack.pop()!
        if (key === to)
          return true
        if (seen.has(key))
          continue
        seen.add(key)
        stack.push(...(after.get(key) ?? []))
      }
      return false
    }
    const result = new Map<string, string[]>()
    for (const [segment, part] of segmentParts) {
      const n = Number(segment.slice(segment.lastIndexOf('#') + 1))
      const previous = n === 2 ? part : `${part}#${n - 1}`
      const between = [...(after.get(previous) ?? [])].filter(key => key !== segment && reaches(key, segment))
      result.set(segment, [...new Set(between.map(label))])
    }
    return result
  }

  /** Pairs the `'property'` check keeps in source order and the final load order does not. */
  function reorderedPairs(order: string[]): ReorderedPair[] {
    const rank = (key: string) => order.indexOf(key)
    const { after } = partDependencies(leaves, 'property')
    const pairs = new Map<string, ReorderedPair>()
    for (const [earlier, laterKeys] of after) {
      for (const later of laterKeys) {
        if (rank(earlier) > rank(later)) {
          const pair = { earlier: label(earlier), later: label(later) }
          pairs.set(JSON.stringify(pair), pair)
        }
      }
    }
    return [...pairs.values()]
  }

  /**
   * Merges small media parts of the same layer group and load strategy (`js` flags included)
   * into one part, loaded when any of their queries matches. Unless `mergeSmall` is `'strategy'`,
   * only parts that load at the same widths are merged.
   */
  function mergeSmallParts(keys: string[]) {
    const groups = new Map<string, string[]>()
    for (const key of keys) {
      const info = infos.get(key)!
      if (!info.media)
        continue
      let group = `${info.layer ?? ''}|${info.strategy}|${info.renderBlocking ? 'b' : ''}${info.preload ? 'p' : ''}|${info.auto ?? ''}`
      if (options.media.mergeSmall !== 'strategy') {
        const widths = viewportSignature(info.media)
        if (widths === undefined)
          continue
        group += `|${widths}`
      }
      groups.set(group, [...(groups.get(group) ?? []), key])
    }

    for (const members of groups.values()) {
      if (members.length < 2)
        continue
      const first = infos.get(members[0]!)!
      const info: PartState = {
        ...(first.layer ? { layer: first.layer } : {}),
        media: members.map(key => infos.get(key)!.media!).join(', '),
        merged: true,
        strategy: first.strategy,
        ...loadFlags(first),
        ...(first.auto ? { auto: first.auto } : {}),
      }
      const memberSet = new Set(members)
      const list = leaves.filter(leaf => memberSet.has(leaf.key))
      const css = buildPart(list).toString().trim()
      if (measureSize(css, options.sizeUnit) < getSizeLimit('minSize', publicInfo(info), options))
        continue

      const key = `${MERGED_KEY_PREFIX}${info.layer ?? ''}|${info.media}`
      list.forEach((leaf) => {
        leaf.key = key
      })
      infos.set(key, info)
      leavesByKey.set(key, list)
      builtCss.set(key, css)
      extracted.add(key)
    }
  }

  /**
   * A part that stays in the source is loaded before every extracted part. When it used to
   * override an extracted part (`lg:p-8` after `sm:p-4`), it is extracted too, whatever its size.
   *
   * @returns key of each part extracted this way → keys of the extracted parts it used to override
   */
  function extractOverriddenParts(): Map<string, string[]> {
    const forced = new Map<string, string[]>()
    if (extracted.size === 0)
      return forced
    const { firstAppearance, after } = partDependencies(leaves, check)
    const kept = firstAppearance.filter(key => !extracted.has(key))
    let changed = true
    while (changed) {
      changed = false
      for (const key of kept) {
        if (!extracted.has(key) && [...extracted].some(x => after.get(x)?.has(key))) {
          extracted.add(key)
          changed = true
        }
      }
    }
    for (const key of kept) {
      if (extracted.has(key))
        forced.set(key, [...extracted].filter(x => x !== key && after.get(x)?.has(key)))
    }
    return forced
  }
}

const MERGED_KEY_PREFIX = '\0merged:'

/**
 * The widths at which a query matches, per media type, color scheme and pointer (see
 * `getMediaMatch`), as a string; `undefined` when it uses a feature the evaluator does not know.
 */
function viewportSignature(query: string): string | undefined {
  const { match, unknown } = getMediaMatch(query)
  return unknown ? undefined : JSON.stringify(Object.keys(match).sort().map(env => match[env as keyof typeof match]))
}

function publicInfo({ strategy: _, renderBlocking: _b, preload: _p, auto: _a, ...info }: PartState): PartInfo {
  return info
}

/** A part made of the given leaves, each one inside clones of its wrappers. */
function buildPart(leaves: Leaf[]): Root {
  const root = postcss.root()
  const clones = new Map<Container, Container>()

  for (const leaf of leaves) {
    let parent: Container = root
    for (const ancestor of leaf.ancestors) {
      let clone = clones.get(ancestor)
      if (!clone) {
        clone = (ancestor as unknown as ChildNode).clone() as unknown as Container
        clone.removeAll()
        parent.append(clone)
        clones.set(ancestor, clone)
      }
      parent = clone
    }
    parent.append(leaf.node.clone())
  }

  fixStatementSemicolons([root, ...clones.values()])
  return root
}

/**
 * Splits the leaves of a part bigger than `maxSize` into consecutive chunks of about the
 * same size. A chunk that is still too big is split again, a single leaf is never split.
 */
function chunkLeaves(parentLeaves: Leaf[], css: string, maxSize: number, unit: SizeUnit): string[] {
  const leaves = expandLeaves(parentLeaves)
  if (leaves.length < 2)
    return [css]

  const raw = byteLength(css)
  // For gzip, the limit is converted to raw bytes with the compression ratio of the whole part.
  const ratio = unit === 'gzip' ? measureSize(css, unit) / raw : 1
  const count = Math.max(2, Math.ceil(raw * ratio / maxSize))
  const total = leaves.reduce((sum, leaf) => sum + leaf.size, 0)
  const target = total / count

  const groups: Leaf[][] = Array.from({ length: count }, () => [])
  let offset = 0
  for (const leaf of leaves) {
    // A leaf goes to the chunk its middle falls into.
    const index = Math.min(count - 1, Math.floor((offset + leaf.size / 2) / target))
    groups[index]!.push(leaf)
    offset += leaf.size
  }

  return groups
    .filter(group => group.length > 0)
    .flatMap((group) => {
      const chunk = buildPart(group).toString().trim()
      return measureSize(chunk, unit) > maxSize && group.length > 1
        ? chunkLeaves(group, chunk, maxSize, unit)
        : [chunk]
    })
}

/**
 * Replaces leaves that are grouping at-rules (`@media`, `@layer`, `@supports`, ...) by their
 * children, recursively, so a part made of one big `@media` block can be chunked.
 * Style rules, `@keyframes`, `@font-face` etc. are never split.
 */
function expandLeaves(leaves: Leaf[]): Leaf[] {
  return leaves.flatMap((leaf) => {
    const node = leaf.node
    if (node.type !== 'atrule' || !node.nodes?.length)
      return [leaf]
    const name = node.name.toLowerCase()
    if (name !== 'layer' && !CONDITIONAL_AT_RULES.has(name))
      return [leaf]
    const ancestors = [...leaf.ancestors, node as Container]
    return expandLeaves(node.nodes.map(child => ({ node: child, ancestors, key: leaf.key, size: byteLength(child.toString()) })))
  })
}

function prependLayerOrder(root: Root, order: string[]) {
  const statement = postcss.atRule({ name: 'layer', params: order.join(', ') })
  statement.raws.afterName = ' '
  statement.raws.between = ''
  statement.raws.semicolon = true

  const first = root.first
  if (first?.type === 'atrule' && first.name.toLowerCase() === 'layer' && !first.nodes
    && first.params.replace(/\s/g, '') === order.join(',')) {
    return
  }

  if (first?.type === 'atrule' && first.name.toLowerCase() === 'charset')
    first.after(statement)
  else
    root.prepend(statement)

  statement.raws.before = ''
  const next = statement.next()
  if (next && !next.raws.before)
    next.raws.before = ''
}

/** A body-less at-rule that became the last child must keep its `;`. */
function fixStatementSemicolons(containers: Iterable<Container>) {
  for (const container of containers) {
    const last = container.last
    if (last?.type === 'atrule' && !last.nodes)
      container.raws.semicolon = true
  }
}
