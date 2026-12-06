import { createHash } from 'node:crypto'
import { posix } from 'pathe'

export function contentHash(content: string, length = 8): string {
  return createHash('sha256').update(content).digest('base64url').replace(/[-_]/g, '').slice(0, length)
}

/** `(width >= 1000px) and (orientation: landscape)` → `w-gte-1000px-and-orientation-landscape` */
export function slugify(value: string, maxLength = 40): string {
  const slug = value
    .toLowerCase()
    .replace(/min-width/g, 'w-gte')
    .replace(/max-width/g, 'w-lte')
    .replace(/min-height/g, 'h-gte')
    .replace(/max-height/g, 'h-lte')
    .replace(/\bwidth\b/g, 'w')
    .replace(/\bheight\b/g, 'h')
    .replace(/>=/g, '-gte-')
    .replace(/<=/g, '-lte-')
    .replace(/>/g, '-gt-')
    .replace(/</g, '-lt-')
    .replace(/[^a-z0-9.]+/g, '-')
    .replace(/\./g, '_')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')

  return slug.slice(0, maxLength).replace(/-$/, '') || 'part'
}

/** `_nuxt/entry.Bmnl9JM7.css` → `entry` */
export function getSourceStem(fileName: string): string {
  return posix.basename(fileName).split('.')[0] || 'style'
}

/**
 * File name of a split part, next to its source file.
 *
 * The name only depends on the part's own content (not on the source hash), so a part
 * that did not change keeps its URL (and its browser cache) across deployments.
 * Layer parts do not even contain the source name, so equal layers of different
 * source files share one file.
 */
export function getPartFileName(sourceFileName: string, part: { layer?: string, media?: string, css: string }): string {
  const dir = posix.dirname(sourceFileName)
  const hash = contentHash(part.css)

  const label = part.layer
    ? ['layer', slugify(part.layer, 24), part.media ? slugify(part.media) : ''].filter(Boolean).join('.')
    : `${getSourceStem(sourceFileName)}.${slugify(part.media ?? 'part')}`

  const base = `${label}.${hash}.css`
  return dir === '.' ? base : `${dir}/${base}`
}
