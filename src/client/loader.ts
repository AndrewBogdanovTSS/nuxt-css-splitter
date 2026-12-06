/**
 * Client manifest: source file (relative to `buildAssetsDir`) → parts as `[file, strategy, media?]`,
 * in the order they had in the source.
 */
export type ClientManifest = Record<string, Array<[file: string, strategy: string, media?: string]>>

/**
 * Browser loader. It is minified by `scripts/build-loader.ts` and inlined into the HTML,
 * so it must stay self-contained: no imports, no references to anything outside of its body.
 *
 * For every `<link rel="stylesheet">` of a split source file (already in the page or added later,
 * e.g. by Vite when a lazy chunk is loaded) it inserts the parts according to their load strategy.
 * Every part is inserted right after the closest preceding part of the same source (or after the
 * source itself), so the parts keep the relative order they had in the source.
 *
 * Parts the server already rendered (`link` / `blocking` strategies, on source links marked with
 * `data-css-split`) are not inserted again; while the document is loading, such a source is only
 * handled once all of its server-rendered parts are parsed, so the order is known.
 */
export function cssSplitterLoader(manifest: ClientManifest): void {
  const keys = Object.keys(manifest)
  const handled = new WeakSet<Element>()
  const pending = new Set<HTMLLinkElement>()
  const SERVER_STRATEGIES = ['link', 'blocking']

  const findKey = (path: string): string | undefined => {
    for (const key of keys) {
      if (path === key || path.slice(-key.length - 1) === `/${key}`)
        return key
    }
    return undefined
  }

  const findLink = (href: string): HTMLLinkElement | undefined => {
    const links = document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"]')
    for (let i = 0; i < links.length; i++) {
      if (links[i]!.getAttribute('href') === href)
        return links[i]
    }
    return undefined
  }

  const handle = (link: HTMLLinkElement) => {
    if (handled.has(link) || !link.relList || !link.relList.contains('stylesheet'))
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
    const fromServer = link.hasAttribute('data-css-split')

    if (fromServer && document.readyState === 'loading') {
      for (const [file, strategy] of parts) {
        if (SERVER_STRATEGIES.includes(strategy) && !findLink(base + file)) {
          pending.add(link)
          return
        }
      }
    }

    pending.delete(link)
    handled.add(link)

    const insert = (index: number) => {
      const [file, , media] = parts[index]!
      if (findLink(base + file))
        return
      let anchor: Element = link
      for (let i = index - 1; i >= 0; i--) {
        const previous = findLink(base + parts[i]![0])
        if (previous) {
          anchor = previous
          break
        }
      }
      const part = document.createElement('link')
      part.rel = 'stylesheet'
      part.href = base + file
      if (media)
        part.media = media
      if (link.crossOrigin !== null)
        part.crossOrigin = link.crossOrigin
      part.setAttribute('data-css-splitter', '')
      anchor.parentNode!.insertBefore(part, anchor.nextSibling)
    }

    parts.forEach(([, strategy, media], index) => {
      if (fromServer && SERVER_STRATEGIES.includes(strategy))
        return

      if (strategy === 'js' && media && typeof matchMedia === 'function') {
        const mql = matchMedia(media)
        if (mql.matches) {
          insert(index)
        }
        else {
          const onChange = (event: { matches: boolean }) => {
            if (!event.matches)
              return
            insert(index)
            if (mql.removeEventListener)
              mql.removeEventListener('change', onChange)
            else
              mql.removeListener(onChange)
          }
          if (mql.addEventListener)
            mql.addEventListener('change', onChange)
          else
            mql.addListener(onChange)
        }
      }
      else if (strategy === 'idle') {
        const run = () => insert(index)
        if (typeof requestIdleCallback === 'function')
          requestIdleCallback(run, { timeout: 2000 })
        else if (document.readyState === 'complete')
          setTimeout(run, 1)
        else
          addEventListener('load', run)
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
      record.addedNodes.forEach((node) => {
        if (node.nodeName === 'LINK')
          handle(node as HTMLLinkElement)
      })
    }
    handlePending()
  }).observe(document.head, { childList: true })

  scan()
  document.addEventListener('DOMContentLoaded', scan)
}
