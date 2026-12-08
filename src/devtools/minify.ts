import { createRequire } from 'node:module'
import { directoryToURL, resolveModule } from '@nuxt/kit'
import postcss from 'postcss'
import type { ChildNode, Container } from 'postcss'

export interface CssMinifier {
  /** Shown in the DevTools tab, e.g. `lightningcss`. */
  name: string
  minify: (css: string, file: string) => string | Promise<string>
}

export interface MinifierOptions {
  /** `build.cssMinify` of the Vite config. */
  cssMinify?: boolean | 'esbuild' | 'lightningcss'
  /** `build.cssTarget` of the resolved Vite config. */
  cssTarget?: string | string[] | false
  /** `css.lightningcss` of the Vite config. */
  lightningcss?: Record<string, unknown>
  /** Directories to resolve the minifiers from (project root, `modulesDir`). */
  paths: string[]
}

function tryResolve(id: string, from: string[]): string | undefined {
  for (const dir of from) {
    try {
      return resolveModule(id, { url: directoryToURL(dir) })
    }
    catch {
      // Not found from there: try the next directory.
    }
  }
  return undefined
}

/**
 * Loads a package the way Vite would see it: from the project, else from Vite's own
 * dependencies (`lightningcss` is a dependency of Vite 8, `esbuild` an optional one).
 */
function loadFromVite<T>(id: string, paths: string[]): T | undefined {
  const nuxt = tryResolve('nuxt', paths)
  const builder = nuxt && tryResolve('@nuxt/vite-builder', [nuxt])
  const vite = builder && tryResolve('vite', [builder])
  for (const base of [...paths.map(dir => `${dir}/`), vite].filter(Boolean) as string[]) {
    try {
      return createRequire(base)(id) as T
    }
    catch {
      // Not found from there: try the next base.
    }
  }
  return undefined
}

const BROWSERS: Record<string, string> = {
  chrome: 'chrome',
  edge: 'edge',
  firefox: 'firefox',
  safari: 'safari',
  ios: 'ios_saf',
  opera: 'opera',
  samsung: 'samsung',
}

/** `['chrome111', 'safari16.4']` → Lightning CSS targets, as Vite converts `build.cssTarget`. */
export function convertTargets(cssTarget: string | string[] | false | undefined): Record<string, number> | undefined {
  if (!cssTarget)
    return undefined
  const targets: Record<string, number> = {}
  for (const target of [cssTarget].flat()) {
    const match = target.toLowerCase().match(/^([a-z]+)(\d+)(?:\.(\d+))?(?:\.(\d+))?$/)
    const browser = match && BROWSERS[match[1]!]
    if (!browser)
      continue
    const version = (Number(match[2]) << 16) | (Number(match[3] ?? 0) << 8) | Number(match[4] ?? 0)
    if (targets[browser] === undefined || version < targets[browser]!)
      targets[browser] = version
  }
  return Object.keys(targets).length > 0 ? targets : undefined
}

/** Last resort: removes comments and whitespace, nothing else. */
export function minifyWhitespace(css: string): string {
  const root = postcss.parse(css)
  root.walkComments((comment) => {
    comment.remove()
  })
  const clean = (container: Container) => {
    container.each((node: ChildNode) => {
      if (node.type === 'decl') {
        node.raws = { before: '', between: ':' }
        node.value = node.value.replace(/\s+/g, ' ').trim()
      }
      else if (node.type === 'rule') {
        node.raws = { before: '', between: '', after: '', semicolon: false }
        node.selector = node.selector.replace(/\s*([>+~,])\s*/g, '$1').replace(/\s+/g, ' ').trim()
        clean(node)
      }
      else if (node.type === 'atrule') {
        node.raws = { before: '', afterName: node.params ? ' ' : '', between: '', after: '', semicolon: false }
        node.params = node.params.replace(/\s+/g, ' ').trim()
        if (node.nodes)
          clean(node)
      }
    })
  }
  clean(root)
  root.raws.after = ''
  return root.toString()
}

/**
 * The CSS minifier of the production build: Lightning CSS (Vite 8 default), esbuild when
 * `build.cssMinify` is `'esbuild'`, or a whitespace-only minifier when neither can be loaded.
 */
export function loadCssMinifier(options: MinifierOptions): CssMinifier {
  if (options.cssMinify === false)
    return { name: 'none (build.cssMinify: false)', minify: css => css }

  if (options.cssMinify === 'esbuild') {
    const esbuild = loadFromVite<{ transformSync: (code: string, options: Record<string, unknown>) => { code: string } }>('esbuild', options.paths)
    if (esbuild) {
      return {
        name: 'esbuild',
        minify: css => esbuild.transformSync(css, { loader: 'css', minify: true, ...(options.cssTarget ? { target: options.cssTarget } : {}) }).code,
      }
    }
  }

  // Also when esbuild is asked for but can not be loaded.
  const lightningcss = loadFromVite<{ transform: (options: Record<string, unknown>) => { code: Uint8Array } }>('lightningcss', options.paths)
  if (lightningcss) {
    const targets = convertTargets(options.cssTarget)
    return {
      name: 'lightningcss',
      minify: (css, file) => {
        const { visitor: _v, cssModules: _m, customAtRules: _c, ...config } = options.lightningcss ?? {}
        return new TextDecoder().decode(lightningcss.transform({
          ...config,
          ...(targets ? { targets } : {}),
          filename: file,
          code: new TextEncoder().encode(css),
          minify: true,
        }).code)
      },
    }
  }

  return { name: 'whitespace only (no CSS minifier found)', minify: minifyWhitespace }
}
