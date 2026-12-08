import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { join } from 'pathe'
import { afterAll, describe, expect, it } from 'vitest'
import type { ViteDevServer } from 'vite'

import { resolveSplitOptions } from '../../src/core/options'
import type { UserSplitOptions } from '../../src/core/options'
import { processCssAssets } from '../../src/core/process'
import { evaluateMedia, getMediaMatch, getWidthRanges } from '../../src/devtools/media'
import type { MediaEnv } from '../../src/devtools/media'
import { convertTargets, loadCssMinifier, minifyWhitespace } from '../../src/devtools/minify'
import { createDevtoolsReport, previewCss, serializeOptions } from '../../src/devtools/report'
import type { PreviewSource } from '../../src/devtools/report'
import { createDevtoolsHandler, DEVTOOLS_ROUTE } from '../../src/devtools/server'
import { joinRoute } from '../../src/devtools/setup'
import { getReportPath, readBuildReport, writeBuildReport } from '../../src/devtools/storage'
import { isBundledCss } from '../../src/devtools/collect'

const rootDir = fileURLToPath(new URL('../..', import.meta.url))

/** The options as the module resolves them. */
function moduleOptions(user: UserSplitOptions & { cascadeCheck?: 'warn' | 'error' | false, asyncChunks?: boolean } = {}) {
  return { ...resolveSplitOptions(user), cascadeCheck: user.cascadeCheck !== false, assetsDir: '_nuxt', asyncChunks: !!user.asyncChunks }
}

describe('devtools: media queries', () => {
  const env: MediaEnv = { width: 800, height: 900, type: 'screen', colorScheme: 'light' }

  it.each([
    ['(min-width: 768px)', true],
    ['(min-width: 801px)', false],
    ['(max-width: 50em)', true],
    ['(width >= 48rem)', true],
    ['(700px < width <= 800px)', true],
    ['(800px < width)', false],
    ['screen and (min-width: 600px)', true],
    ['only screen and (max-width: 600px)', false],
    ['print', false],
    ['not print', true],
    ['not all and (min-width: 1000px)', true],
    ['(min-width: 1000px), (orientation: portrait)', true],
    ['(prefers-color-scheme: dark)', false],
    ['(prefers-reduced-motion: no-preference)', true],
    ['(hover: hover) and (pointer: fine)', true],
    ['(min-aspect-ratio: 16/9)', false],
    ['(min-resolution: 2dppx)', false],
    ['((min-width: 500px) and (max-width: 900px)) or (orientation: landscape)', true],
    // A media type is not allowed in a condition.
    ['(min-width: 2000px) or print', undefined],
    ['not ((min-width: 500px) and (max-width: 900px))', false],
  ])('%s → %s', (query, expected) => {
    expect(evaluateMedia(query, env)).toBe(expected)
  })

  it('returns undefined for unknown features, unless the rest decides', () => {
    expect(evaluateMedia('(some-feature: on)', env)).toBeUndefined()
    expect(evaluateMedia('(some-feature: on) and (min-width: 2000px)', env)).toBe(false)
    expect(evaluateMedia('(some-feature: on), (min-width: 10px)', env)).toBe(true)
  })

  it('follows the media type and the color scheme', () => {
    expect(evaluateMedia('print', { ...env, type: 'print' })).toBe(true)
    expect(evaluateMedia('(hover: hover)', { ...env, type: 'print' })).toBe(false)
    expect(evaluateMedia('(prefers-color-scheme: dark)', { ...env, colorScheme: 'dark' })).toBe(true)
  })

  it('turns a query into ranges of widths', () => {
    const base = { height: 900, type: 'screen' as const, colorScheme: 'light' as const }
    expect(getWidthRanges('(min-width: 768px)', base)).toEqual({ ranges: [[768, null]], unknown: false })
    expect(getWidthRanges('(max-width: 767.98px)', base).ranges).toEqual([[0, 767]])
    expect(getWidthRanges('(40rem <= width < 64rem)', base).ranges).toEqual([[640, 1023]])
    expect(getWidthRanges('(max-width: 400px), (min-width: 1000px)', base).ranges).toEqual([[0, 400], [1000, null]])
    expect(getWidthRanges('print', base).ranges).toEqual([])
    expect(getWidthRanges('(foo: bar)', base)).toEqual({ ranges: [], unknown: true })
  })

  it('gives the ranges of every media type and color scheme', () => {
    const { match } = getMediaMatch('print and (min-width: 600px)')
    expect(match['screen-light']).toEqual([])
    expect(match['print-light']).toEqual([[600, null]])
    expect(match['print-dark']).toEqual([[600, null]])
  })
})

describe('devtools: preview', () => {
  const css = `
@layer reset, components;
@layer reset { *, *::before { box-sizing: border-box } }
@layer components {
  .card { padding: 8px; border: 1px solid #ddd }
  @media (min-width: 768px) { .card { padding: 24px; border-radius: 8px } }
}
.title { font-size: 20px }
@media (min-width: 1000px) { .title { font-size: 32px } }
@media print { .title { color: black } }
`

  it('splits the dev CSS with the options resolved as the module does', async () => {
    const report = await previewCss(
      [{ file: '_nuxt/entry.css', css, inputs: ['assets/main.css'] }],
      { ...moduleOptions({ minSize: 0, layers: ['components'] }), minify: minifyWhitespace, minifier: 'whitespace', date: new Date(0) },
    )

    expect(report).toMatchObject({ kind: 'preview', date: '1970-01-01T00:00:00.000Z', minifier: 'whitespace', sizeUnit: 'bytes', asyncChunks: false, errors: [], skipped: [] })
    const [file] = report.files
    expect(file).toMatchObject({ file: '_nuxt/entry.css', async: false, inputs: ['assets/main.css'], kept: [], warnings: [], conflicts: [] })
    expect(file!.layers).toEqual([{ name: 'reset' }, { name: 'components', group: 'components' }])
    expect(file!.parts.map(part => [part.layer, part.media, part.strategy])).toEqual([
      ['components', undefined, 'blocking'],
      ['components', '(min-width: 768px)', 'js'],
      [undefined, '(min-width: 1000px)', 'js'],
      [undefined, 'print', 'link'],
    ])
    expect(file!.originalSize).toBeGreaterThan(file!.transformedSize)
    for (const part of file!.parts) {
      expect(part.size).toBeGreaterThan(0)
      expect(part.gzip).toBeGreaterThan(0)
    }
    expect(file!.parts[1]!.match!['screen-light']).toEqual([[768, null]])
    expect(file!.parts[3]!.match!['screen-light']).toEqual([])
    expect(file!.parts[3]!.match!['print-light']).toEqual([[0, null]])
    expect(file!.parts[0]!.match).toBeUndefined()
  })

  it('measures the minified CSS, as the build does', async () => {
    const plain = await previewCss([{ file: '_nuxt/entry.css', css }], moduleOptions({ minSize: 0 }))
    const minified = await previewCss([{ file: '_nuxt/entry.css', css }], { ...moduleOptions({ minSize: 0 }), minify: minifyWhitespace })
    expect(minified.files[0]!.originalSize).toBeLessThan(plain.files[0]!.originalSize)
  })

  it('lists parts kept because of minSize, warnings and cascade conflicts', async () => {
    const report = await previewCss([
      // `print` comes first: a small part after an extracted one is extracted too, to keep the cascade.
      { file: '_nuxt/entry.css', css: '@media print{.b{color:black}}@media (min-width:1000px){.a{color:blue}}.a{color:red}' },
      { file: '_nuxt/hazard.css', css: '@media (min-width:1px){@layer a{.x{color:red}}}@layer a{.y{color:red}}@media (min-width:2px){.z{color:red}}' },
    ], moduleOptions({ minSize: part => part.media === 'print' ? 1000 : 0 }))

    const [entry, hazard] = report.files
    expect(entry!.parts.map(part => part.media)).toEqual(['(min-width: 1000px)'])
    expect(entry!.kept).toEqual([{ media: 'print', strategy: 'link', size: 29, minSize: 1000 }])
    expect(entry!.conflicts).toHaveLength(1)
    expect(entry!.conflicts[0]).toContain('color')
    expect(hazard!.parts.map(part => part.media)).toEqual(['(min-width: 2px)'])
    expect(hazard!.warnings).toEqual([expect.stringContaining('Layered content is not moved')])
  })

  it('skips async CSS unless asyncChunks is set, and reports minify errors', async () => {
    const sources: PreviewSource[] = [
      { file: '_nuxt/entry.css', css: '@media print{.a{color:black}}' },
      { file: '_nuxt/index.css', css: '@media print{.b{color:black}}', async: true },
    ]
    const options = moduleOptions({ minSize: 0 })

    const skipped = await previewCss(sources, options)
    expect(skipped.files.map(file => file.file)).toEqual(['_nuxt/entry.css'])
    expect(skipped.skipped).toEqual([{ file: '_nuxt/index.css', size: 29, gzip: expect.any(Number) }])

    const split = await previewCss(sources, {
      ...options,
      asyncChunks: true,
      minify: () => {
        throw new Error('broken\nstack')
      },
    })
    expect(split.files.map(file => [file.file, file.async, file.parts.length])).toEqual([['_nuxt/entry.css', false, 1], ['_nuxt/index.css', true, 1]])
    expect(split.errors).toEqual(['_nuxt/entry.css: not minified, broken', '_nuxt/index.css: not minified, broken'])
  })

  it('builds the report of a production build from processCssAssets', () => {
    const sources = { '_nuxt/entry.A.css': '.a{color:red}@media (min-width:1000px){.a{color:blue}}', '_nuxt/plain.B.css': '.b{color:red}' }
    const options = moduleOptions({ minSize: 0 })
    const report = createDevtoolsReport(processCssAssets(sources, options), {
      kind: 'build',
      options,
      asyncChunks: false,
      sources,
      skipped: { '_nuxt/page.C.css': '.c{color:red}' },
      async: new Set(['_nuxt/page.C.css']),
    })
    expect(report.kind).toBe('build')
    expect(report.minifier).toBeUndefined()
    expect(report.files.map(file => [file.file, file.parts.length, file.transformedSize])).toEqual([['_nuxt/entry.A.css', 1, 13], ['_nuxt/plain.B.css', 0, 13]])
    expect(report.skipped.map(file => file.file)).toEqual(['_nuxt/page.C.css'])
  })

  it('serializes options to JSON', () => {
    expect(serializeOptions(resolveSplitOptions({ maxSize: Number.POSITIVE_INFINITY, minSize: function limit() {
      return 1
    }, media: { exclude: [/hover/] } }))).toMatchObject({ minSize: '[function limit]', maxSize: 'Infinity', media: { exclude: ['/hover/'] } })
  })
})

describe('devtools: minify', () => {
  it('converts the Vite cssTarget into Lightning CSS targets', () => {
    expect(convertTargets(['chrome111', 'edge111', 'firefox114', 'safari16.4', 'es2020'])).toEqual({
      chrome: 111 << 16,
      edge: 111 << 16,
      firefox: 114 << 16,
      safari: (16 << 16) | (4 << 8),
    })
    expect(convertTargets(false)).toBeUndefined()
    expect(convertTargets('es2015')).toBeUndefined()
  })

  it('removes whitespace and comments only', () => {
    expect(minifyWhitespace('/* c */\n.a ,  .b > .c {\n  color : red ;\n  margin: 0  auto;\n}\n@media (min-width: 1px) {\n  .a { color: blue; }\n}\n'))
      .toBe('.a,.b>.c{color:red;margin:0 auto}@media (min-width: 1px){.a{color:blue}}')
  })

  it('loads Lightning CSS from Vite, as the build minifies with it', async () => {
    const minifier = loadCssMinifier({ paths: [rootDir], cssTarget: ['chrome111'] })
    expect(minifier.name).toBe('lightningcss')
    expect(await minifier.minify('.a {\n  color: #ff0000;\n}\n@media (min-width: 768px) { .a { color: blue } }', 'a.css'))
      .toBe('.a{color:red}@media (width>=768px){.a{color:#00f}}')
    expect(loadCssMinifier({ paths: [rootDir], cssMinify: false }).name).toMatch(/^none/)
    expect(loadCssMinifier({ paths: [rootDir], cssMinify: 'esbuild' }).name).toBe('esbuild')
  })
})

describe('devtools: dev server', () => {
  it('recognizes the CSS that ends up in a bundle', () => {
    expect(isBundledCss('/assets/main.css')).toBe(true)
    expect(isBundledCss('/__uno.css')).toBe(true)
    expect(isBundledCss('/app.vue?vue&type=style&index=0&lang.css')).toBe(true)
    expect(isBundledCss('/assets/main.scss')).toBe(true)
    expect(isBundledCss('/assets/main.css?inline')).toBe(false)
    expect(isBundledCss('/assets/main.css?url')).toBe(false)
    expect(isBundledCss('/app.vue')).toBe(false)
  })

  it('joins the route with app.baseURL', () => {
    expect(joinRoute('/', DEVTOOLS_ROUTE)).toBe('/__css-splitter')
    expect(joinRoute('/base/', DEVTOOLS_ROUTE)).toBe('/base/__css-splitter')
    expect(joinRoute('./', DEVTOOLS_ROUTE)).toBe('/__css-splitter')
  })

  const dir = mkdtempSync(join(tmpdir(), 'css-splitter-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it('stores the build report outside of the output', () => {
    expect(getReportPath('/project')).toBe('/project/node_modules/.cache/nuxt-css-splitter/report.json')
    const path = getReportPath(dir)
    expect(readBuildReport(path)).toBeUndefined()
    const options = moduleOptions()
    const report = createDevtoolsReport(processCssAssets({}, options), { kind: 'build', options, asyncChunks: false, sources: {} })
    writeBuildReport(path, report)
    expect(readBuildReport(path)).toEqual(report)
    writeBuildReport(path, { ...report, version: 0 as 1 })
    expect(readBuildReport(path)).toBeUndefined()
  })

  async function request(handler: ReturnType<typeof createDevtoolsHandler>, url: string) {
    const headers: Record<string, string> = {}
    let body = ''
    let nextCalled = false
    const res = {
      statusCode: 200,
      setHeader: (name: string, value: string) => {
        headers[name.toLowerCase()] = value
      },
      end: (chunk?: string) => {
        body = chunk ?? ''
      },
    } as unknown as ServerResponse
    await handler({ url: url.slice(DEVTOOLS_ROUTE.length + 1) || '/', originalUrl: url } as unknown as IncomingMessage, res, () => {
      nextCalled = true
    })
    return { status: res.statusCode, headers, body, nextCalled }
  }

  it('serves the page, the icon, the version and the build report', async () => {
    const watcher = new EventEmitter()
    const server = { watcher, config: { root: dir, base: '/_nuxt/', build: {} } } as unknown as ViteDevServer
    const reportPath = join(dir, 'handler-report.json')
    const handler = createDevtoolsHandler(server, {
      route: `/${DEVTOOLS_ROUTE}`,
      assetsDir: '_nuxt',
      splitOptions: moduleOptions(),
      asyncChunks: false,
      reportPath,
      minifier: { paths: [rootDir] },
    })

    const page = await request(handler, `/${DEVTOOLS_ROUTE}/`)
    expect(page.headers['content-type']).toContain('text/html')
    expect(page.body).toContain('<title>CSS Splitter</title>')
    expect(page.body).toContain('api/preview')

    const redirect = await request(handler, `/${DEVTOOLS_ROUTE}`)
    expect(redirect.status).toBe(302)
    expect(redirect.headers.location).toBe(`/${DEVTOOLS_ROUTE}/`)

    expect((await request(handler, `/${DEVTOOLS_ROUTE}/icon.svg`)).body).toContain('<svg')
    expect(JSON.parse((await request(handler, `/${DEVTOOLS_ROUTE}/api/build`)).body)).toBeNull()

    const version = JSON.parse((await request(handler, `/${DEVTOOLS_ROUTE}/api/version`)).body)
    expect(version.build).toBe(0)
    watcher.emit('change', join(dir, 'app.vue'))
    await new Promise(resolve => setTimeout(resolve, 400))
    expect(JSON.parse((await request(handler, `/${DEVTOOLS_ROUTE}/api/version`)).body).preview).not.toBe(version.preview)

    // Files Vite does not serve do not count.
    const before = JSON.parse((await request(handler, `/${DEVTOOLS_ROUTE}/api/version`)).body).preview
    watcher.emit('change', join(dir, 'node_modules/x/index.js'))
    await new Promise(resolve => setTimeout(resolve, 400))
    expect(JSON.parse((await request(handler, `/${DEVTOOLS_ROUTE}/api/version`)).body).preview).toBe(before)

    const options = moduleOptions()
    writeBuildReport(reportPath, createDevtoolsReport(processCssAssets({}, options), { kind: 'build', options, asyncChunks: false, sources: {} }))
    expect(JSON.parse((await request(handler, `/${DEVTOOLS_ROUTE}/api/build`)).body).kind).toBe('build')
    expect(JSON.parse((await request(handler, `/${DEVTOOLS_ROUTE}/api/version`)).body).build).toBeGreaterThan(0)

    expect((await request(handler, `/${DEVTOOLS_ROUTE}/other`)).nextCalled).toBe(true)
  })
})
