import type { ChildNode, Container } from 'postcss'

export interface OrderableLeaf {
  node: ChildNode
  ancestors: Container[]
  key: string
}

/** `[family id, index]`: the id is `${layer}\n${important}\n${family}`, the index counts declarations in source order. */
type Declaration = [id: string, index: number]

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

/** The declarations of every leaf, in source order. */
function collectDeclarations(leaves: OrderableLeaf[]): Declaration[][] {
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

  const visit = (node: ChildNode, layer: string, out: Declaration[]) => {
    if (node.type === 'decl') {
      out.push([`${layer}\n${node.important === true}\n${propertyFamily(node.prop)}`, index++])
      return
    }
    if (node.type === 'atrule' && node.name.toLowerCase().endsWith('keyframes'))
      return
    if ('nodes' in node && node.nodes) {
      const inner = layerName(node as Container, layer)
      ;(node as Container).each((child) => {
        visit(child, inner, out)
      })
    }
  }

  return leaves.map((leaf) => {
    const out: Declaration[] = []
    visit(leaf.node, leaf.ancestors.reduce((name, ancestor) => layerName(ancestor, name), ''), out)
    return out
  })
}

export interface PartDependencies {
  /** Keys in order of first appearance. */
  firstAppearance: string[]
  /** Key → keys of the parts that have to come after it. */
  after: Map<string, Set<string>>
}

/** Dependencies between the parts, when leaf `i` (with declarations `declarations[i]`) belongs to part `keys[i]`. */
function dependencies(keys: string[], declarations: Declaration[][]): PartDependencies {
  const firstAppearance = [...new Set(keys)]
  // family id → key → [min, max] declaration index
  const ranges = new Map<string, Map<string, [number, number]>>()

  keys.forEach((key, i) => {
    for (const [id, index] of declarations[i]!) {
      let byKey = ranges.get(id)
      if (!byKey) {
        byKey = new Map()
        ranges.set(id, byKey)
      }
      const range = byKey.get(key)
      if (range)
        range[1] = index
      else
        byKey.set(key, [index, index])
    }
  })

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
 * Part X has to come before part Y when a declaration of X precedes a declaration of Y of the
 * same property family, in the same cascade layer and with the same importance (selectors are
 * not compared: utility classes on one element are different selectors).
 */
export function partDependencies(leaves: OrderableLeaf[]): PartDependencies {
  return dependencies(leaves.map(leaf => leaf.key), collectDeclarations(leaves))
}

/** Separates a part key from its run number while cycles are split. */
const RUN = '\u0001'

/** Keys that are part of a cycle (they have to come both before and after another part). */
function keysInCycles({ firstAppearance, after }: PartDependencies): Set<string> {
  const cyclic = new Set<string>()
  for (const start of firstAppearance) {
    const seen = new Set<string>()
    const stack = [...after.get(start)!]
    while (stack.length > 0) {
      const key = stack.pop()!
      if (key === start) {
        cyclic.add(start)
        break
      }
      if (seen.has(key))
        continue
      seen.add(key)
      stack.push(...after.get(key)!)
    }
  }
  return cyclic
}

/**
 * Splits the parts that interleave both ways into segments, so that one load order keeps
 * every declaration after the declarations it used to override:
 *
 * ```css
 * @media (a) { .x { color: blue } }
 * @media (b) { .y { color: red } }
 * @media (a) { .z { color: green } }
 * ```
 *
 * One `(a)` part would be loaded either before or after `(b)`, and an element with
 * `x y z` would be red instead of green. Here `(a)` becomes two segments, `(a)` and `(a)#2`,
 * loaded as `(a)`, `(b)`, `(a)#2`.
 *
 * The parts in a cycle are first cut into runs of consecutive leaves (in source order, which
 * is always a valid order), then consecutive runs of one part are merged back as long as no
 * cycle comes back. Leaves are re-keyed in place.
 *
 * @returns new segment key → key of its part
 */
export function splitCycles(leaves: OrderableLeaf[]): Map<string, string> {
  const declarations = collectDeclarations(leaves)
  const original = leaves.map(leaf => leaf.key)
  const cyclic = keysInCycles(dependencies(original, declarations))
  if (cyclic.size === 0)
    return new Map()

  // Runs of consecutive leaves of the parts in a cycle (leaves of other parts do not end a run).
  const runs = new Map<string, number>()
  let previous: string | undefined
  const keys = original.map((key) => {
    if (!cyclic.has(key))
      return key
    if (key !== previous)
      runs.set(key, (runs.get(key) ?? 0) + 1)
    previous = key
    return `${key}${RUN}${runs.get(key)}`
  })

  const isAcyclic = () => keysInCycles(dependencies(keys, declarations)).size === 0

  // Merge each run into the previous segment of its part while that keeps the graph acyclic.
  for (const [key, count] of runs) {
    let target = `${key}${RUN}1`
    for (let run = 2; run <= count; run++) {
      const segment = `${key}${RUN}${run}`
      const indices = keys.flatMap((k, i) => k === segment ? [i] : [])
      indices.forEach((i) => {
        keys[i] = target
      })
      if (!isAcyclic()) {
        indices.forEach((i) => {
          keys[i] = segment
        })
        target = segment
      }
    }
  }

  // Name the segments `key`, `key#2`, ... in order of first appearance.
  const names = new Map<string, string>()
  const counts = new Map<string, number>()
  const segments = new Map<string, string>()
  keys.forEach((id, i) => {
    if (!id.includes(RUN) || names.has(id))
      return
    const key = original[i]!
    const n = (counts.get(key) ?? 0) + 1
    counts.set(key, n)
    const name = n === 1 ? key : `${key}#${n}`
    names.set(id, name)
    if (n > 1)
      segments.set(name, key)
  })
  leaves.forEach((leaf, i) => {
    leaf.key = names.get(keys[i]!) ?? keys[i]!
  })

  return segments
}

/**
 * Orders the parts of a stylesheet so that, as far as possible, every declaration still comes
 * after the declarations it used to override.
 *
 * Parts are merged by key (all `@media (min-width: 768px)` blocks of a file go into one part),
 * so their order is not obvious: UnoCSS, for example, outputs a shortcut with a `md:` variant
 * before the `sm:` utilities, and ordering parts by first appearance would load `md:` before `sm:`.
 *
 * The parts are sorted topologically by {@link partDependencies}; ties keep their order of
 * first appearance. Cycles are removed beforehand by {@link splitCycles}; if one is left,
 * the earliest remaining part comes first.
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
    const next = firstAppearance.find(k => remaining.has(k) && indegree.get(k) === 0)
      ?? firstAppearance.find(k => remaining.has(k))!
    remaining.delete(next)
    ordered.push(next)
    after.get(next)!.forEach(t => indegree.set(t, indegree.get(t)! - 1))
  }

  return ordered
}
