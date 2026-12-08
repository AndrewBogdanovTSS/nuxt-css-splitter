import type { AtRule, Container, Root } from 'postcss'
import type { LayerSplitOptions } from './types'

const LAYER_IN_IMPORT_RE = /\blayer\(([^)]*)\)/i

/** Splits `a, b.c` (an `@layer` statement or block prelude) into names. */
export function parseLayerNames(params: string): string[] {
  return params.split(',').map(n => n.trim()).filter(Boolean)
}

/** Full (dotted) name of the layer `node` declares, or `null` when the layer is anonymous. */
export function getLayerBlockName(node: AtRule): string | null {
  const name = node.params.trim()
  return name === '' ? null : name
}

/**
 * Named layers of a stylesheet in order of first appearance, as the cascade sees them:
 * `@layer a { @layer b {} }` produces `a`, `a.b`.
 */
export function collectLayerOrder(root: Root): string[] {
  const order: string[] = []
  const seen = new Set<string>()
  const add = (name: string) => {
    if (!seen.has(name)) {
      seen.add(name)
      order.push(name)
    }
  }

  const walk = (container: Container, prefix: string | null | undefined) => {
    container.each((node) => {
      if (node.type !== 'atrule') {
        if (node.type === 'rule')
          walk(node, prefix)
        return
      }

      const name = node.name.toLowerCase()

      if (name === 'import') {
        const layer = LAYER_IN_IMPORT_RE.exec(node.params)?.[1]?.trim()
        if (layer && prefix !== null)
          add(prefix ? `${prefix}.${layer}` : layer)
        return
      }

      if (name === 'layer') {
        if (!node.nodes) {
          // statement: `@layer a, b;`
          if (prefix !== null)
            parseLayerNames(node.params).forEach(n => add(prefix ? `${prefix}.${n}` : n))
          return
        }

        const own = getLayerBlockName(node)
        // Inside an anonymous layer names can not be referenced from outside.
        const full = own === null || prefix === null ? null : prefix ? `${prefix}.${own}` : own
        if (full) {
          // `@layer a.b {}` declares `a` first, then `a.b`.
          const segments = full.split('.')
          segments.forEach((_, i) => add(segments.slice(0, i + 1).join('.')))
        }
        walk(node, full)
        return
      }

      if (node.nodes)
        walk(node, prefix)
    })
  }

  walk(root, undefined)
  return order
}

const CONDITIONAL_AT_RULES = new Set(['media', 'supports', 'container', 'scope', 'when', 'else'])

/**
 * Why the named layer order can not be declared at the top of the stylesheet without changing
 * it, or `undefined` when it can:
 * - an anonymous layer comes before the first appearance of a named layer: the declaration
 *   would move the named layer before it;
 * - a named layer first appears inside a conditional rule (`@media`, `@supports`, ...): its
 *   position depends on the condition, the declaration would make it unconditional.
 */
export function getLayerOrderHazard(root: Root): string | undefined {
  const seen = new Set<string>()
  let anonymous = false
  let hazard: string | undefined

  const appear = (name: string, conditional: boolean) => {
    if (seen.has(name))
      return
    seen.add(name)
    if (anonymous)
      hazard ??= `the anonymous cascade layer before "${name}"`
    else if (conditional)
      hazard ??= `the cascade layer "${name}" is first declared inside a conditional rule`
  }

  const walk = (container: Container, prefix: string | null | undefined, conditional: boolean) => {
    container.each((node) => {
      if (hazard)
        return false
      if (node.type === 'rule') {
        walk(node, prefix, conditional)
        return
      }
      if (node.type !== 'atrule')
        return

      const name = node.name.toLowerCase()
      if (name === 'import') {
        const layer = LAYER_IN_IMPORT_RE.exec(node.params)?.[1]?.trim()
        if (layer && prefix !== null)
          appear(prefix ? `${prefix}.${layer}` : layer, conditional)
        return
      }
      if (name === 'layer') {
        if (!node.nodes) {
          if (prefix !== null)
            parseLayerNames(node.params).forEach(n => appear(prefix ? `${prefix}.${n}` : n, conditional))
          return
        }
        const own = getLayerBlockName(node)
        if (own === null) {
          anonymous = true
          walk(node, null, conditional)
          return
        }
        if (prefix === null) {
          walk(node, null, conditional)
          return
        }
        const full = prefix ? `${prefix}.${own}` : own
        const segments = full.split('.')
        segments.forEach((_, i) => appear(segments.slice(0, i + 1).join('.'), conditional))
        walk(node, full, conditional)
        return
      }
      if (node.nodes)
        walk(node, prefix, conditional || CONDITIONAL_AT_RULES.has(name))
    })
  }

  walk(root, undefined, false)
  return hazard
}

/**
 * Resolves the file group of a (full) layer name according to the `split` option,
 * or `undefined` when the layer is not extracted.
 */
export function getLayerGroup(fullName: string, options: LayerSplitOptions): string | undefined {
  if (!options.enabled)
    return undefined

  const { split } = options
  const covers = (selector: string) => fullName === selector || fullName.startsWith(`${selector}.`)

  if (split === 'all')
    return fullName.split('.')[0]

  if (Array.isArray(split)) {
    // The most specific selector wins: `base.reset` over `base`.
    return split.filter(covers).sort((a, b) => b.length - a.length)[0]
  }

  let best: { group: string, length: number } | undefined
  for (const [group, selectors] of Object.entries(split)) {
    for (const selector of selectors) {
      if (covers(selector) && (!best || selector.length > best.length))
        best = { group, length: selector.length }
    }
  }
  return best?.group
}
