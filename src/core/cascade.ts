import type { ChildNode, Container, Root, Rule } from 'postcss'

import { mayOverlap } from './media-query'

const BASE_KEY = '|'

interface RuleInfo {
  order: number
  key: string
  selector: string
  layer: string
  media: string
  /** `@media` queries around the rule, from the outside in. */
  queries: string[]
  declarations: Map<string, boolean>
}

export interface CascadeConflict {
  selector: string
  property: string
  /** Media query / layer of the moved rule. */
  movedTo: string
  /** Where the rule that used to win now loses: `source` or another part. */
  overriddenBy: string
}

export function normalizeSelector(selector: string): string {
  return selector.replace(/\s+/g, ' ').replace(/\s*([>+~,])\s*/g, '$1').trim()
}

export function describeKey(key: string): string {
  if (key === BASE_KEY)
    return 'the source file'
  const [layer, media] = key.split('|')
  return [layer && `@layer ${layer}`, media && `@media ${media}`].filter(Boolean).join(' × ')
}

/**
 * Finds declarations whose winner changes when parts are moved after the source:
 * a moved rule that used to be overridden by a later rule with the same selector, the same
 * cascade layer and the same importance now comes last and wins (and the same between parts
 * loaded in another order than they appeared in).
 *
 * The check is deliberately simple: equal selectors only (specificity is not computed). Rules whose
 * `@media` conditions can never match together are skipped (see `mayOverlap`); other conditions
 * (`@supports`, `@container`) are not compared.
 */
export function findCascadeConflicts(
  root: Root,
  keyOf: (node: ChildNode) => string | undefined,
  partOrder: string[],
): CascadeConflict[] {
  const rules: RuleInfo[] = []
  let order = 0
  let anonymous = 0
  const rank = (key: string) => key === BASE_KEY ? -1 : partOrder.indexOf(key)

  const walk = (container: Container, ctx: { key: string, selectors: string[], layer: string, media: string, queries: string[] }) => {
    container.each((node) => {
      const key = keyOf(node) ?? ctx.key

      if (node.type === 'atrule') {
        const name = node.name.toLowerCase()
        if (!node.nodes || name === 'keyframes' || name.endsWith('keyframes'))
          return
        let { layer, media, queries } = ctx
        if (name === 'layer')
          layer = node.params.trim() ? (layer ? `${layer}.${node.params.trim()}` : node.params.trim()) : `anonymous-${anonymous++}`
        if (name === 'media' || name === 'supports' || name === 'container')
          media = `${media}@${name} ${node.params.trim()}`
        if (name === 'media')
          queries = [...queries, node.params.trim()]
        walk(node, { key, selectors: ctx.selectors, layer, media, queries })
        return
      }

      if (node.type !== 'rule')
        return

      const rule = node as Rule
      const selectors = [...ctx.selectors, normalizeSelector(rule.selector)]
      const declarations = new Map<string, boolean>()
      rule.each((child) => {
        if (child.type === 'decl')
          declarations.set(child.prop.toLowerCase(), child.important === true)
      })
      if (declarations.size > 0)
        rules.push({ order: order++, key, selector: selectors.join(' & '), layer: ctx.layer, media: ctx.media, queries: ctx.queries, declarations })
      walk(rule, { key, selectors, layer: ctx.layer, media: ctx.media, queries: ctx.queries })
    })
  }

  walk(root, { key: BASE_KEY, selectors: [], layer: '', media: '', queries: [] })

  const groups = new Map<string, RuleInfo[]>()
  for (const rule of rules) {
    const id = `${rule.layer}\n${rule.selector}`
    const group = groups.get(id)
    if (group)
      group.push(rule)
    else
      groups.set(id, [rule])
  }

  const conflicts: CascadeConflict[] = []
  const seen = new Set<string>()

  for (const group of groups.values()) {
    for (let i = 0; i < group.length; i++) {
      const earlier = group[i]!
      for (let j = i + 1; j < group.length; j++) {
        const later = group[j]!
        if (earlier.key === later.key || rank(earlier.key) < rank(later.key))
          continue
        if (earlier.queries.length > 0 && later.queries.length > 0 && !mayOverlap(earlier.queries, later.queries))
          continue
        // `earlier` now comes after `later`
        for (const [property, important] of earlier.declarations) {
          if (!later.declarations.has(property) || later.declarations.get(property) !== important)
            continue
          const conflict = {
            selector: earlier.selector,
            property,
            movedTo: describeKey(earlier.key),
            overriddenBy: describeKey(later.key),
          }
          const id = JSON.stringify(conflict)
          if (!seen.has(id)) {
            seen.add(id)
            conflicts.push(conflict)
          }
        }
      }
    }
  }

  return conflicts
}

export function formatConflict(conflict: CascadeConflict): string {
  return `"${conflict.selector} { ${conflict.property} }" moved to ${conflict.movedTo} now overrides a later declaration in ${conflict.overriddenBy}.`
}
