/**
 * Client manifest: source file (relative to `buildAssetsDir`) → parts as `[file, strategy, media?]`,
 * in the order they have to be loaded in.
 */
/**
 * Client manifest: source file (relative to `buildAssetsDir`) → parts as
 * `[file, strategy, media?, renderBlocking?]`, in the order they have to be loaded in.
 * `renderBlocking` is `1` for `js` parts that hold the first paint when they match while the page loads.
 */
export type ClientManifest = Record<string, Array<[file: string, strategy: string, media?: string, renderBlocking?: 1]>>

/** `window.__cssSplitter`: set by the loader. */
export interface CssSplitterRuntime {
  /** Resolves when every inserted part whose media matched at insertion time is loaded (or failed). */
  ready: () => Promise<void>
}

/**
 * Browser loader. It is minified by `scripts/build-loader.ts` and inlined into the HTML,
 * so it must stay self-contained: no imports, no references to anything outside of its body.
 *
 * For every `<link rel="stylesheet">` of a split source file (already in the page or added later,
 * e.g. by Vite when a lazy chunk is loaded) it inserts the parts according to their load strategy.
 * Every part is inserted right after the closest preceding part of the same source (or after the
 * source itself), so the parts keep their order. Each source gets its own part links, even when
 * another source already loaded the same file: its position in the cascade matters.
 *
 * Parts the server already rendered (`link` / `blocking` strategies, right after source links
 * marked with `data-css-split`) are not inserted again; while the document is loading, such a
 * source is only handled once all of its server-rendered parts are parsed, so the order is known.
 *
 * Parts get the `media` of their source too (`<link media="print">`), and its `rel` and `title`
 * (alternate style sheets). A part flagged `renderBlocking` gets `blocking="render"` only when it
 * matches while the document is loading: later inserts (resize, lazy chunks) never block. When a source link is removed, its parts are removed and its pending
 * media listeners are dropped.
 */
export function cssSplitterLoader(manifest: ClientManifest): void {
  const keys = Object.keys(manifest)
  const sources = new Map<HTMLLinkElement, () => void>()
  const pending = new Set<HTMLLinkElement>()
  const loading = new Set<Promise<void>>()
  const SERVER_STRATEGIES = ['link', 'blocking']
  const MARK = 'data-css-splitter'

  const findKey = (path: string): string | undefined => {
    for (const key of keys) {
      if (path === key || path.slice(-key.length - 1) === `/${key}`)
        return key
    }
    return undefined
  }

  const isStylesheet = (node: Node): node is HTMLLinkElement =>
    node.nodeName === 'LINK' && !!(node as HTMLLinkElement).relList && (node as HTMLLinkElement).relList.contains('stylesheet')

  /** Conjunction of two media query lists: `print` and `(min-width: 1px), (max-width: 2px)`. */
  const combine = (a: string, b?: string): string => {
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

  const track = (part: HTMLLinkElement) => {
    const promise = new Promise<void>((resolve) => {
      const done = () => {
        loading.delete(promise)
        resolve()
      }
      part.addEventListener('load', done)
      part.addEventListener('error', () => {
        console.error(`[nuxt-css-splitter] Failed to load ${part.href}`)
        done()
      })
    })
    loading.add(promise)
  }

  const handle = (link: HTMLLinkElement) => {
    if (sources.has(link) || !isStylesheet(link) || link.hasAttribute(MARK))
      return
    const href = link.getAttribute('href')
    if (!href)
      return
    const path = href.split(/[?#]/)[0]!
    const key = findKey(path)
    if (!key)
      return

    const base = path.slice(0, path.length - key.length)
    const parts = manifest[key]!
    const own: Array<HTMLLinkElement | undefined> = []

    if (link.hasAttribute('data-css-split')) {
      // Parts rendered by the server follow their source.
      let next = link.nextElementSibling
      while (next && next.hasAttribute(MARK)) {
        const nextHref = next.getAttribute('href')
        const index = parts.findIndex(([file], i) => !own[i] && base + file === nextHref)
        if (index >= 0)
          own[index] = next as HTMLLinkElement
        next = next.nextElementSibling
      }
      if (document.readyState === 'loading' && parts.some(([, strategy], i) => SERVER_STRATEGIES.includes(strategy) && !own[i])) {
        pending.add(link)
        return
      }
    }

    pending.delete(link)
    const cleanups: Array<() => void> = []
    sources.set(link, () => {
      cleanups.forEach(cleanup => cleanup())
      own.forEach(part => part && part.remove())
    })

    const sourceMedia = link.media && link.media !== 'all' ? link.media : ''

    const insert = (index: number) => {
      if (own[index] || !link.isConnected)
        return
      const [file, , media, blocking] = parts[index]!
      let anchor: Element = link
      for (let i = index - 1; i >= 0; i--) {
        if (own[i] && own[i]!.isConnected) {
          anchor = own[i]!
          break
        }
      }
      const part = document.createElement('link')
      part.rel = link.rel
      if (link.title)
        part.title = link.title
      part.href = base + file
      const partMedia = combine(sourceMedia, media)
      if (partMedia)
        part.media = partMedia
      if (link.crossOrigin !== null)
        part.crossOrigin = link.crossOrigin
      part.setAttribute(MARK, '')
      own[index] = part
      if (typeof matchMedia !== 'function' || matchMedia(partMedia || 'all').matches) {
        // Hold the first paint, like a stylesheet of the server HTML. Set before the insertion.
        if (blocking && document.readyState === 'loading')
          part.setAttribute('blocking', 'render')
        track(part)
      }
      anchor.parentNode!.insertBefore(part, anchor.nextSibling)
    }

    parts.forEach(([, strategy, media], index) => {
      if (own[index])
        return

      const query = combine(sourceMedia, media)
      if (strategy === 'js' && query && typeof matchMedia === 'function') {
        const mql = matchMedia(query)
        if (mql.matches) {
          insert(index)
          return
        }
        const onChange = (event: { matches: boolean }) => {
          if (!event.matches)
            return
          insert(index)
          stop()
        }
        const stop = () => {
          if (mql.removeEventListener)
            mql.removeEventListener('change', onChange)
          else
            mql.removeListener(onChange)
        }
        if (mql.addEventListener)
          mql.addEventListener('change', onChange)
        else
          mql.addListener(onChange)
        cleanups.push(stop)
      }
      else if (strategy === 'idle') {
        const run = () => insert(index)
        if (typeof requestIdleCallback === 'function') {
          const id = requestIdleCallback(run, { timeout: 2000 })
          cleanups.push(() => cancelIdleCallback(id))
        }
        else if (document.readyState === 'complete') {
          setTimeout(run, 1)
        }
        else {
          addEventListener('load', run)
          cleanups.push(() => removeEventListener('load', run))
        }
      }
      else {
        insert(index)
      }
    })
  }

  const handlePending = () => pending.forEach(handle)

  const scan = () => {
    const links = document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"]')
    for (let i = 0; i < links.length; i++)
      handle(links[i]!)
    handlePending()
  }

  new MutationObserver((records) => {
    for (const record of records) {
      record.removedNodes.forEach((node) => {
        const remove = sources.get(node as HTMLLinkElement)
        if (remove && !(node as HTMLLinkElement).isConnected) {
          sources.delete(node as HTMLLinkElement)
          remove()
        }
        pending.delete(node as HTMLLinkElement)
      })
      record.addedNodes.forEach((node) => {
        if (isStylesheet(node))
          handle(node)
      })
    }
    handlePending()
  }).observe(document.head, { childList: true })

  ;(window as unknown as { __cssSplitter: CssSplitterRuntime }).__cssSplitter = {
    ready: () => Promise.all([...loading]).then(() => {}),
  }

  scan()
  document.addEventListener('DOMContentLoaded', scan)
}
