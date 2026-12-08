export interface ServerManifestPart {
  file: string
  strategy: string
  media?: string
}

export type ServerManifest = Record<string, ServerManifestPart[]>

const LINK_RE = /<link\b[^>]*>/gi
const SERVER_STRATEGIES = new Set(['link', 'blocking'])

function getAttr(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)
  return match ? (match[1] ?? match[2] ?? match[3]) : undefined
}

function hasAttr(tag: string, name: string): boolean {
  return new RegExp(`\\s${name}(?:\\s*=|\\s|/?>)`, 'i').test(tag)
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
}

function isStylesheet(tag: string): boolean {
  return (getAttr(tag, 'rel') ?? '').toLowerCase().split(/\s+/).includes('stylesheet')
}

/**
 * Conjunction of two media query lists, the media type first:
 * `print` and `(min-width: 1px), (max-width: 2px)` → `print and (min-width: 1px), print and (max-width: 2px)`.
 * Kept in sync with `combine` in `src/client/loader.ts`.
 */
export function combineMedia(a: string, b?: string): string {
  if (!b)
    return a
  if (!a)
    return b
  const list = (query: string) => query.split(',').map(q => q.trim()).filter(Boolean)
  const out: string[] = []
  for (const x of list(a)) {
    for (const y of list(b))
      out.push(x[0] !== '(' || y[0] === '(' ? `${x} and ${y}` : `${y} and ${x}`)
  }
  return out.join(', ')
}

/** Finds the manifest key of an asset URL (`/_nuxt/entry.X.css?v=1` → `entry.X.css`). */
export function findManifestKey(href: string, manifest: ServerManifest): string | undefined {
  const path = href.split(/[?#]/)[0]!
  for (const key in manifest) {
    if (path === key || path.endsWith(`/${key}`))
      return key
  }
  return undefined
}

export interface TransformHeadOptions {
  manifest: ServerManifest
  /** Inline loader script contents, `undefined` to skip it. */
  loaderCode?: string
}

/**
 * Rewrites the `<head>` chunks of a rendered page:
 * - parts loaded by `link` / `blocking` strategies are rendered right after their source `<link>`;
 * - source links get `data-css-split`, so the loader knows those parts are already there;
 * - the loader is inserted before the first stylesheet (or at the end of the head).
 */
export function transformHead(head: string[], options: TransformHeadOptions): string[] {
  const { manifest, loaderCode } = options
  let loaderInserted = loaderCode === undefined
  let nonce: string | undefined

  for (const chunk of head) {
    const script = /<script\b[^>]*\snonce\s*=\s*"([^"]+)"/i.exec(chunk)
    if (script) {
      nonce = script[1]
      break
    }
  }

  const loaderTag = () => `<script data-css-splitter${nonce ? ` nonce="${escapeAttr(nonce)}"` : ''}>${loaderCode}</script>`

  const result = head.map(chunk => chunk.replace(LINK_RE, (tag) => {
    if (!isStylesheet(tag))
      return tag

    let prefix = ''
    if (!loaderInserted) {
      prefix = loaderTag()
      loaderInserted = true
    }

    const href = getAttr(tag, 'href')
    const key = href ? findManifestKey(href, manifest) : undefined
    if (!href || !key)
      return prefix + tag

    const base = href.split(/[?#]/)[0]!.slice(0, -key.length)
    const crossorigin = hasAttr(tag, 'crossorigin') ? ` crossorigin${getAttr(tag, 'crossorigin') ? `="${escapeAttr(getAttr(tag, 'crossorigin')!)}"` : ''}` : ''

    const sourceMedia = getAttr(tag, 'media')?.trim()
    const media = (part: ServerManifestPart) => combineMedia(
      sourceMedia && sourceMedia.toLowerCase() !== 'all' ? sourceMedia : '',
      part.strategy === 'link' ? part.media : undefined,
    )
    const rel = getAttr(tag, 'rel')!
    const title = getAttr(tag, 'title')

    // Every source gets its own parts, even when another source rendered the same file:
    // its position in the cascade matters.
    let parts = ''
    for (const part of manifest[key]!) {
      if (!SERVER_STRATEGIES.has(part.strategy))
        continue
      const partMedia = media(part)
      parts += `<link rel="${escapeAttr(rel)}" href="${escapeAttr(base + part.file)}"${partMedia ? ` media="${escapeAttr(partMedia)}"` : ''}${title ? ` title="${escapeAttr(title)}"` : ''}${crossorigin} data-css-splitter>`
    }

    const marked = tag.replace(/^<link\b/i, '<link data-css-split')
    return prefix + marked + parts
  }))

  if (!loaderInserted)
    result.push(loaderTag())

  return result
}
