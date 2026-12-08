import { basename, relative } from 'pathe'
import type { ResolvedConfig, ViteDevServer } from 'vite'

import type { PreviewSource } from './report'

/** Requests whose CSS ends up in a chunk's CSS file (not `?inline`, `?url`, `?raw`). */
const CSS_RE = /\.(?:css|less|sass|scss|styl|stylus|pcss|postcss|sss)(?:$|\?)/
const NOT_BUNDLED_RE = /[?&](?:inline|url|raw|direct|worker|sharedworker)\b/
const DYNAMIC_IMPORT_RE = /\bimport\s*\(\s*(["'`])([^"'`$]+)\1\s*\)/g
const MAX_MODULES = 10_000

export function isBundledCss(url: string): boolean {
  return CSS_RE.test(url) && !NOT_BUNDLED_RE.test(url)
}

/** Removes the queries Vite adds on the way to the browser (`?import`, `?t=`). */
function normalizeUrl(url: string): string {
  return url
    .replace(/([?&])(?:import|t=\d+)(?=&|$)/g, '$1')
    .replace(/[?&]+$/, '')
    .replace(/\?&+/, '?')
}

/** Absolute path of the client entry, from the resolved Vite config of the client. */
export function getClientEntry(config: ResolvedConfig): string | undefined {
  type BuildOptions = { rolldownOptions?: { input?: unknown }, rollupOptions?: { input?: unknown } }
  const builds = [config.environments?.client?.build, config.build] as Array<BuildOptions | undefined>
  for (const build of builds) {
    const input = build?.rolldownOptions?.input ?? build?.rollupOptions?.input
    if (typeof input === 'string')
      return input
    if (input && typeof input === 'object' && !Array.isArray(input) && typeof (input as Record<string, unknown>).entry === 'string')
      return (input as Record<string, string>).entry
  }
  return undefined
}

/** The URL the browser requests for a file. */
function fileToUrl(file: string, root: string): string {
  const path = file.replaceAll('\\', '/')
  const rel = relative(root, path)
  return rel.startsWith('..') || /^[a-z]:/i.test(rel) ? `/@fs${path.startsWith('/') ? '' : '/'}${path}` : `/${rel}`
}

/** Name shown for a module URL: relative to the root, without Vite's prefixes. */
export function displayUrl(url: string, root: string): string {
  const clean = url.replace(/^\/@fs/, '').replace(/^\/@id\/(?:__x00__)?/, '')
  if (clean.startsWith(`${root}/`))
    return clean.slice(root.length + 1)
  const nodeModules = clean.lastIndexOf('/node_modules/')
  if (nodeModules !== -1)
    return clean.slice(nodeModules + 1)
  return clean.replace(/^\//, '')
}

interface Edge {
  url: string
  dynamic: boolean
}

export interface CollectOptions {
  /** Absolute path of the client entry (see `getClientEntry`). */
  entry: string
  /** Directory of the CSS assets in the bundle, e.g. `_nuxt`. */
  assetsDir: string
}

export interface CollectResult {
  sources: PreviewSource[]
  errors: string[]
  /** Number of modules of the client graph that were visited. */
  modules: number
}

/**
 * Collects the CSS the production build would put in each CSS file, from the client environment
 * of the dev server:
 *
 * 1. every module reachable from the client entry is transformed (most are already, the browser
 *    requested them), so the graph is complete and UnoCSS / Tailwind see every class;
 * 2. the CSS modules reachable from the entry through static imports, in import order, make the
 *    entry CSS (`_nuxt/entry.css`) (imports of the entry module itself count as static, as Nuxt
 *    loads the app from `entry.async` with `import()` in dev); each module imported with `import()` that is not part of the
 *    entry starts an async file with the CSS it reaches that is not already in the entry;
 * 3. each CSS module is transformed again with `?direct`, which makes Vite return the CSS itself
 *    instead of the JS that injects it.
 *
 * Rollup's chunking is not reproduced: CSS shared by several async chunks goes to the first one.
 */
export async function collectDevCss(server: ViteDevServer, options: CollectOptions): Promise<CollectResult> {
  const environment = server.environments.client
  const graph = environment.moduleGraph
  const root = server.config.root.replaceAll('\\', '/')
  const base = server.config.base
  const errors: string[] = []
  const entryUrl = fileToUrl(options.entry, root)

  const edges = new Map<string, Edge[]>()
  const toModuleUrl = (specifier: string) => {
    const url = specifier.startsWith(base) ? `/${specifier.slice(base.length)}` : specifier
    return normalizeUrl(url)
  }

  // 1. Crawl the graph, one level at a time.
  let level = [entryUrl]
  const seen = new Set(level)
  while (level.length > 0 && seen.size < MAX_MODULES) {
    const next: string[] = []
    await Promise.all(level.map(async (url) => {
      try {
        const result = await environment.transformRequest(url)
        const module = await graph.getModuleByUrl(url)
        if (!module)
          return
        const dynamic = new Set<string>()
        for (const match of (result?.code ?? '').matchAll(DYNAMIC_IMPORT_RE))
          dynamic.add(toModuleUrl(match[2]!))
        const list: Edge[] = []
        for (const imported of module.importedModules) {
          const importedUrl = normalizeUrl(imported.url)
          list.push({ url: importedUrl, dynamic: dynamic.has(importedUrl) })
          if (!seen.has(importedUrl) && !isBundledCss(importedUrl) && seen.size < MAX_MODULES) {
            seen.add(importedUrl)
            next.push(importedUrl)
          }
        }
        edges.set(url, list)
      }
      catch (error) {
        errors.push(`${displayUrl(url, root)}: ${(error as Error).message.split('\n')[0]}`)
      }
    }))
    level = next
  }

  // `entry.async` (used in dev) only loads the real entry with `import()`: that is the entry too.
  for (const edge of edges.get(entryUrl) ?? [])
    edge.dynamic = false

  // 2. Group the CSS modules by file.
  const owned = new Set<string>()
  const staticCss = (start: string): string[] => {
    const css: string[] = []
    const visit = (url: string) => {
      if (owned.has(url))
        return
      owned.add(url)
      if (isBundledCss(url)) {
        css.push(url)
        return
      }
      for (const edge of edges.get(url) ?? []) {
        if (!edge.dynamic)
          visit(edge.url)
      }
    }
    visit(start)
    return css
  }

  const files: Array<{ file: string, css: string[], async: boolean }> = [
    { file: `${options.assetsDir}/entry.css`, css: staticCss(entryUrl), async: false },
  ]
  const names = new Set(['entry'])
  const queue = [entryUrl]
  const walked = new Set(queue)
  // Breadth first, so pages come before the components they load lazily.
  for (let i = 0; i < queue.length; i++) {
    for (const edge of edges.get(queue[i]!) ?? []) {
      if (edge.dynamic && !owned.has(edge.url)) {
        const css = staticCss(edge.url)
        if (css.length > 0) {
          const stem = basename(edge.url.split('?')[0]!).replace(/\.[^.]+$/, '') || 'chunk'
          let name = stem
          for (let n = 2; names.has(name); n++)
            name = `${stem}-${n}`
          names.add(name)
          files.push({ file: `${options.assetsDir}/${name}.css`, css, async: true })
        }
      }
      if (!walked.has(edge.url)) {
        walked.add(edge.url)
        queue.push(edge.url)
      }
    }
  }

  // 3. Read the CSS of every module.
  const sources: PreviewSource[] = []
  for (const file of files) {
    const parts = await Promise.all(file.css.map(url => readCss(server, url).catch((error: Error) => {
      errors.push(`${displayUrl(url, root)}: ${error.message.split('\n')[0]}`)
      return ''
    })))
    const css = parts.filter(Boolean).join('\n')
    if (!css.trim())
      continue
    sources.push({ file: file.file, css, async: file.async, inputs: file.css.map(url => displayUrl(url, root)) })
  }

  return { sources, errors, modules: seen.size }
}

/** The CSS of a module, as Vite serves it to a `<link>` (`?direct`). */
async function readCss(server: ViteDevServer, url: string): Promise<string> {
  const environment = server.environments.client
  const direct = `${url}${url.includes('?') ? '&' : '?'}direct`
  // Always transformed again: UnoCSS and Tailwind generate it from the classes seen so far.
  const cached = await environment.moduleGraph.getModuleByUrl(direct).catch(() => undefined)
  if (cached)
    environment.moduleGraph.invalidateModule(cached)
  const result = await environment.transformRequest(direct)
  if (result && !/^\s*(?:import|export|const)\s/.test(result.code))
    return stripSourceMap(result.code)

  // Fallback: the CSS string of the JS module Vite serves in dev.
  const module = await environment.moduleGraph.getModuleByUrl(url)
  const code = module?.transformResult?.code ?? (await environment.transformRequest(url))?.code ?? ''
  const match = code.match(/const __vite__css = ("(?:[^"\\]|\\.)*")/)
  if (!match)
    throw new Error('no CSS found in the module')
  return stripSourceMap(JSON.parse(match[1]!) as string)
}

function stripSourceMap(css: string): string {
  return css.replace(/\/\*# sourceMappingURL=[^*]*\*\/\s*$/, '')
}
