import type { ChildNode, Container } from 'postcss'

export interface OrderableLeaf {
  node: ChildNode
  ancestors: Container[]
  key: string
}

/**
 * `padding-top` → `padding`, `-webkit-mask-image` → `mask`: declarations that can override
 * each other share a family. Custom properties are kept as they are.
 */
function propertyFamily(prop: string): string {
  const name = prop.toLowerCase()
  if (name.startsWith('--'))
    return name
  return name.replace(/^-(?:webkit|moz|ms|o)-/, '').split('-')[0]!
}

export interface PartDependencies {
  /** Keys in order of first appearance. */
  firstAppearance: string[]
  /** Key → keys of the parts that have to come after it. */
  after: Map<string, Set<string>>
}

/**
 * Part X has to come before part Y when a declaration of X precedes a declaration of Y of the
 * same property family, in the same cascade layer and with the same importance (selectors are
 * not compared: utility classes on one element are different selectors).
 */
export function partDependencies(leaves: OrderableLeaf[]): PartDependencies {
  const firstAppearance: string[] = []
  // `${layer}\n${important}\n${family}` → key → [min, max] declaration index
  const ranges = new Map<string, Map<string, [number, number]>>()
  const anonymous = new WeakMap<Container, string>()
  let anonymousCount = 0
  let index = 0

  const layerName = (node: Container, parent: string): string => {
    if (node.type !== 'atrule' || (node as unknown as { name: string }).name.toLowerCase() !== 'layer')
      return parent
    const own = (node as unknown as { params: string }).params.trim()
    if (!own) {
      let id = anonymous.get(node)
      if (!id) {
        id = `<anonymous-${anonymousCount++}>`
        anonymous.set(node, id)
      }
      return parent ? `${parent}.${id}` : id
    }
    return parent ? `${parent}.${own}` : own
  }

  const record = (key: string, layer: string, prop: string, important: boolean) => {
    const id = `${layer}\n${important}\n${propertyFamily(prop)}`
    let byKey = ranges.get(id)
    if (!byKey) {
      byKey = new Map()
      ranges.set(id, byKey)
    }
    const i = index++
    const range = byKey.get(key)
    if (range)
      range[1] = i
    else
      byKey.set(key, [i, i])
  }

  const visit = (node: ChildNode, key: string, layer: string) => {
    if (node.type === 'decl') {
      record(key, layer, node.prop, node.important === true)
      return
    }
    if (node.type === 'atrule' && node.name.toLowerCase().endsWith('keyframes'))
      return
    if ('nodes' in node && node.nodes) {
      const inner = layerName(node as Container, layer)
      ;(node as Container).each(child => visit(child, key, inner))
    }
  }

  for (const leaf of leaves) {
    if (!firstAppearance.includes(leaf.key))
      firstAppearance.push(leaf.key)
    const layer = leaf.ancestors.reduce((name, ancestor) => layerName(ancestor, name), '')
    visit(leaf.node, leaf.key, layer)
  }

  const after = new Map<string, Set<string>>(firstAppearance.map(k => [k, new Set()]))
  for (const byKey of ranges.values()) {
    if (byKey.size < 2)
      continue
    for (const [x, [minX]] of byKey) {
      for (const [y, [, maxY]] of byKey) {
        if (x !== y && minX < maxY)
          after.get(x)!.add(y)
      }
    }
  }

  return { firstAppearance, after }
}

/**
 * Orders the parts of a stylesheet so that, as far as possible, every declaration still comes
 * after the declarations it used to override.
 *
 * Parts are merged by key (all `@media (min-width: 768px)` blocks of a file go into one part),
 * so their order is not obvious: UnoCSS, for example, outputs a shortcut with a `md:` variant
 * before the `sm:` utilities, and ordering parts by first appearance would load `md:` before `sm:`.
 *
 * The parts are sorted topologically by {@link partDependencies}; ties, and parts that
 * interleave both ways, keep their order of first appearance.
 */
export function orderParts(leaves: OrderableLeaf[]): string[] {
  const { firstAppearance, after } = partDependencies(leaves)
  if (firstAppearance.length < 2)
    return firstAppearance

  const indegree = new Map<string, number>(firstAppearance.map(k => [k, 0]))
  for (const targets of after.values())
    targets.forEach(t => indegree.set(t, indegree.get(t)! + 1))

  const ordered: string[] = []
  const remaining = new Set(firstAppearance)
  while (remaining.size > 0) {
    // Earliest part without unmet constraints; on a cycle, the earliest remaining part.
    const next = firstAppearance.find(k => remaining.has(k) && indegree.get(k) === 0)
      ?? firstAppearance.find(k => remaining.has(k))!
    remaining.delete(next)
    ordered.push(next)
    after.get(next)!.forEach(t => indegree.set(t, indegree.get(t)! - 1))
  }

  return ordered
}
