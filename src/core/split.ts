import postcss from 'postcss'
import type { AtRule, ChildNode, Container, Root } from 'postcss'

import { findCascadeConflicts } from './cascade'
import { collectLayerOrder, getLayerBlockName, getLayerGroup } from './layers'
import { orderParts } from './order'
import { getMediaStrategy, isMediaSelected, normalizeMediaQuery } from './media'
import type { LoadStrategy, SplitOptions, SplitPart, SplitResult } from './types'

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
  /** Inside a conditional at-rule (affects the layer order of the stylesheet). */
  conditional: boolean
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

function getStrategy(key: string, options: SplitOptions): LoadStrategy {
  const { layer, media } = parseKey(key)
  if (media)
    return getMediaStrategy(media, options.media)
  return options.layers.strategies[layer!] ?? options.layers.strategy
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

  if (!wantsMedia && !wantsLayers)
    return { css: source, parts: [], layerOrder, warnings, conflicts: [] }

  const leaves: Leaf[] = []
  const conditionalLayers = new Set<string>()

  const enters = (node: ChildNode, ctx: Context): Context => {
    if (node.type !== 'atrule')
      return ctx

    const name = node.name.toLowerCase()

    if (name === 'layer' && node.nodes) {
      const own = getLayerBlockName(node)
      const layer = own === null || ctx.layer === null
        ? null
        : ctx.layer ? `${ctx.layer}.${own}` : own

      if (layer && ctx.conditional)
        conditionalLayers.add(layer)

      return {
        ...ctx,
        layer,
        layerGroup: ctx.layerGroup ?? (layer ? getLayerGroup(layer, options.layers) : undefined),
      }
    }

    if (name === 'media' && ctx.media === undefined) {
      const query = normalizeMediaQuery(node.params)
      return {
        ...ctx,
        media: isMediaSelected(query, options.media) ? query : null,
        conditional: true,
      }
    }

    if (CONDITIONAL_AT_RULES.has(name))
      return { ...ctx, conditional: true }

    return ctx
  }

  /** Whether a node has to be descended into, because something inside can get another key. */
  const mustDescend = (node: ChildNode, ctx: Context): boolean => {
    if (!('nodes' in node) || !node.nodes || ctx.layer === null)
      return false
    const f = features.get(node)
    if (!f)
      return false
    if (f.anonymousLayer)
      return true
    if (wantsMedia && f.media && ctx.media === undefined)
      return true
    if (wantsLayers && f.layer && ctx.layerGroup === undefined)
      return true
    return false
  }

  const walk = (container: Container, ctx: Context) => {
    container.each((node) => {
      if (node.type === 'atrule') {
        const name = node.name.toLowerCase()
        // Never moved: they have to stay at the top of the source / they define the layer order.
        if (STAY_AT_RULES.has(name) || (name === 'layer' && !node.nodes))
          return
      }

      const nodeCtx = enters(node, ctx)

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

      leaves.push({ node, ancestors: ctx.ancestors, key, size: node.toString().length })
    })
  }

  walk(root, { ancestors: [], layer: undefined, media: undefined, conditional: false })

  // Decide which parts are big enough.
  const sizes = new Map<string, number>()
  for (const leaf of leaves)
    sizes.set(leaf.key, (sizes.get(leaf.key) ?? 0) + leaf.size)

  const extracted = new Set([...sizes].filter(([, size]) => size >= options.minSize).map(([key]) => key))

  if (extracted.size === 0)
    return { css: source, parts: [], layerOrder, warnings, conflicts: [] }

  const movedLeaves = leaves.filter(leaf => extracted.has(leaf.key))
  const movedKeys = new Map<ChildNode, string>(movedLeaves.map(leaf => [leaf.node, leaf.key]))
  const partOrder = orderParts(movedLeaves)
  const conflicts = options.cascadeCheck === false ? [] : findCascadeConflicts(root, node => movedKeys.get(node), partOrder)

  // Build parts, keeping wrappers and order.
  const partRoots = new Map<string, { root: Root, clones: Map<Container, Container> }>()
  const touched = new Set<Container>()
  let movesLayeredContent = false

  for (const leaf of leaves) {
    if (!extracted.has(leaf.key))
      continue

    let part = partRoots.get(leaf.key)
    if (!part) {
      part = { root: postcss.root(), clones: new Map() }
      partRoots.set(leaf.key, part)
    }

    let parent: Container = part.root
    for (const ancestor of leaf.ancestors) {
      let clone = part.clones.get(ancestor)
      if (!clone) {
        clone = (ancestor as unknown as ChildNode).clone() as unknown as Container
        clone.removeAll()
        parent.append(clone)
        part.clones.set(ancestor, clone)
      }
      parent = clone
      if (isLayerBlock(ancestor as unknown as ChildNode))
        movesLayeredContent = true
    }

    parent.append(leaf.node.clone())
    if (isLayerBlock(leaf.node) || (leaf.node.type !== 'decl' && features.get(leaf.node as Container)?.layer))
      movesLayeredContent = true

    leaf.ancestors.forEach(a => touched.add(a))
    leaf.node.remove()
  }

  // Remove wrappers that became empty (deepest first).
  ;[...touched]
    .reverse()
    .forEach((container) => {
      if (container.nodes?.length === 0 && 'remove' in container)
        (container as unknown as ChildNode).remove()
    })

  if (movesLayeredContent && layerOrder.length > 0) {
    prependLayerOrder(root, layerOrder)
    const conditional = layerOrder.filter(l => conditionalLayers.has(l))
    if (conditional.length > 0)
      warnings.push(`Cascade layers first declared inside conditional rules: ${conditional.join(', ')}. Their order is now declared unconditionally.`)
    if (rootFeatures.anonymousLayer)
      warnings.push('The stylesheet has anonymous cascade layers: declaring the named layer order at the top may move named layers before them.')
  }

  fixStatementSemicolons([root, ...touched])

  const parts: SplitPart[] = partOrder.map(key => [key, partRoots.get(key)!] as const).map(([key, { root: partRoot }]) => ({
    key,
    ...parseKey(key),
    strategy: getStrategy(key, options),
    css: partRoot.toString().trim(),
  }))

  return { css: root.toString(), parts, layerOrder, warnings: [...new Set(warnings)], conflicts }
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
