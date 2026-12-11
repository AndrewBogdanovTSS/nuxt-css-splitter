import { describe, expect, it } from 'vitest'

import { toClientManifest } from '../../src/build/loader-code'
import { formatMergedWidths, formatReport, formatViewportSummary } from '../../src/build/report'
import { VIEWPORTS, getLoadPhase, getViewportTotals } from '../../src/build/viewports'
import { getMediaLoad } from '../../src/core/media'
import { resolveSplitOptions } from '../../src/core/options'
import type { UserSplitOptions } from '../../src/core/options'
import { processCssAssets } from '../../src/core/process'
import { splitCss } from '../../src/core/split'
import { evaluateMedia, getMediaMatch } from '../../src/devtools/media'
import { transformHead } from '../../src/runtime/server/inject'
import type { ServerManifest } from '../../src/runtime/server/inject'

const split = (css: string, options: UserSplitOptions = {}) => splitCss(css, resolveSplitOptions({ minSize: 0, ...options }))
const media = (options: UserSplitOptions['media']) => resolveSplitOptions({ media: options }).media
const rule = (selector: string, count: number, prop = 'm') => Array.from({ length: count }, (_, i) => `${selector}${i}{${prop}:${i}px}`).join('')

describe('getMediaLoad', () => {
  it('is off by default', () => {
    expect(getMediaLoad('(min-width: 1px)', media({}))).toEqual({ strategy: 'js' })
  })

  it('sets the flags of the media options on js parts only', () => {
    const options = media({ renderBlocking: true, preload: true })
    expect(getMediaLoad('(min-width: 1px)', options)).toEqual({ strategy: 'js', renderBlocking: true, preload: true })
    // `print` → `link` (default override): the flags mean nothing for parser-inserted links.
    expect(getMediaLoad('print', options)).toEqual({ strategy: 'link' })
  })

  it('takes the first matching override, its missing fields from the media options', () => {
    const options = media({
      preload: true,
      overrides: [
        { match: /width/, renderBlocking: true },
        { match: 'hover', strategy: 'js', preload: false },
        { match: 'print', strategy: 'link', renderBlocking: true },
      ],
    })
    expect(getMediaLoad('(min-width: 1px)', options)).toEqual({ strategy: 'js', renderBlocking: true, preload: true })
    expect(getMediaLoad('(hover: hover)', options)).toEqual({ strategy: 'js' })
    expect(getMediaLoad('print', options)).toEqual({ strategy: 'link' })
    expect(getMediaLoad('(prefers-color-scheme: dark)', options)).toEqual({ strategy: 'js', preload: true })
  })
})

describe('splitCss: renderBlocking / preload', () => {
  it('flags the parts', () => {
    const r = split('@media (min-width:1px){.a{color:red}}@media (hover:hover){.a:hover{color:blue}}@media print{.a{color:black}}', {
      media: { overrides: [{ match: 'print', strategy: 'link' }, { match: 'width', renderBlocking: true, preload: true }] },
    })
    expect(r.parts.map(p => [p.media, p.strategy, p.renderBlocking, p.preload])).toEqual([
      ['(min-width: 1px)', 'js', true, true],
      ['(hover: hover)', 'js', undefined, undefined],
      ['print', 'link', undefined, undefined],
    ])
  })

  it('flags layer × media parts too', () => {
    const r = split('@layer a{@media (min-width:1px){.a{color:red}}}', { layers: { split: ['a'] }, media: { renderBlocking: true } })
    expect(r.parts.map(p => [p.layer, p.media, p.renderBlocking])).toEqual([['a', '(min-width: 1px)', true]])
  })

  it('merges only parts with the same flags (mergeSmall)', () => {
    const css = [
      `@media (min-width:640px){${rule('.a', 4)}}`,
      `@media (min-width:768px){${rule('.a', 4)}}`,
      `@media (hover:hover){${rule('.h', 4)}}`,
      `@media (prefers-color-scheme:dark){${rule('.d', 4)}}`,
    ].join('')
    const r = split(css, { minSize: 80, media: { mergeSmall: 'strategy', overrides: [{ match: 'width', renderBlocking: true }] } })
    expect(r.parts.map(p => [p.media, p.renderBlocking, p.merged])).toEqual([
      ['(min-width: 640px), (min-width: 768px)', true, true],
      ['(hover: hover), (prefers-color-scheme: dark)', undefined, true],
    ])
  })
})

describe('manifests', () => {
  const assets = { '_nuxt/entry.A.css': '.a{color:red}@media (min-width:1px){.a{color:blue}}@media (hover:hover){.a:hover{color:green}}' }
  const result = processCssAssets(assets, { ...resolveSplitOptions({ minSize: 0, media: { overrides: [{ match: 'width', renderBlocking: true, preload: true }] } }), assetsDir: '_nuxt' })

  it('writes the flags to the manifest', () => {
    expect(result.manifest['entry.A.css']!.map(p => [p.media, p.renderBlocking, p.preload])).toEqual([
      ['(min-width: 1px)', true, true],
      ['(hover: hover)', undefined, undefined],
    ])
  })

  it('adds `1` to the client tuple of render-blocking parts only (preload is server-only)', () => {
    const client = toClientManifest(result.manifest)['entry.A.css']!
    expect(client.map(([, strategy, query, blocking]) => [strategy, query, blocking])).toEqual([
      ['js', '(min-width: 1px)', 1],
      ['js', '(hover: hover)', undefined],
    ])
    expect(client[1]).toHaveLength(3)
  })

  it('shows the flags in the build report', () => {
    expect(formatReport(result.report)).toContain('[js, render-blocking, preload]')
  })
})

describe('transformHead: preload', () => {
  const manifest: ServerManifest = {
    'entry.A.css': [
      { file: 'layer.base.X.css', strategy: 'blocking' },
      { file: 'entry.w-gte-1000px.Z.css', strategy: 'js', media: '(width>=1000px)', preload: true, renderBlocking: true },
      { file: 'entry.hover.H.css', strategy: 'js', media: '(hover: hover)' },
      { file: 'entry.print.Y.css', strategy: 'link', media: 'print', preload: true },
    ],
  }

  it('renders a preload of each flagged js part after the server parts', () => {
    const [out] = transformHead(['<link rel="stylesheet" href="/_nuxt/entry.A.css">'], { manifest })
    expect(out).toBe(
      '<link data-css-split rel="stylesheet" href="/_nuxt/entry.A.css">'
      + '<link rel="stylesheet" href="/_nuxt/layer.base.X.css" data-css-splitter>'
      + '<link rel="stylesheet" href="/_nuxt/entry.print.Y.css" media="print" data-css-splitter>'
      + '<link rel="preload" as="style" href="/_nuxt/entry.w-gte-1000px.Z.css" media="(width>=1000px)" data-css-splitter-preload>',
    )
  })

  it('copies crossorigin, the CDN base URL and the source media', () => {
    const [out] = transformHead(['<link rel="stylesheet" href="https://cdn.test/app/_nuxt/entry.A.css" media="screen" crossorigin="anonymous">'], { manifest })
    expect(out).toContain('<link rel="preload" as="style" href="https://cdn.test/app/_nuxt/entry.w-gte-1000px.Z.css" media="screen and (width>=1000px)" crossorigin="anonymous" data-css-splitter-preload>')
  })

  it('does not preload the parts of an alternate style sheet', () => {
    const [out] = transformHead(['<link rel="alternate stylesheet" title="x" href="/_nuxt/entry.A.css">'], { manifest })
    expect(out).not.toContain('preload')
  })
})

describe('media evaluator: touch screens', () => {
  const env = { width: 375, height: 800, type: 'screen' as const, colorScheme: 'light' as const }

  it('evaluates hover / pointer for a touch screen', () => {
    expect(evaluateMedia('(hover: hover) and (pointer: fine)', env)).toBe(true)
    expect(evaluateMedia('(hover: hover) and (pointer: fine)', { ...env, pointer: 'coarse' })).toBe(false)
    expect(evaluateMedia('(hover: none)', { ...env, pointer: 'coarse' })).toBe(true)
    expect(evaluateMedia('(pointer: coarse)', { ...env, pointer: 'coarse' })).toBe(true)
  })

  it('adds touch ranges for screens', () => {
    const { match } = getMediaMatch('(hover: hover), (max-width: 500px)')
    expect(match['screen-light']).toEqual([[0, null]])
    expect(match['screen-light-touch']).toEqual([[0, 500]])
    expect(match['print-light']).toEqual([[0, 500]])
  })
})

describe('merged parts in the report', () => {
  it('lists the widths that load a merged part', () => {
    expect(formatMergedWidths('(width<=1440px), (forced-colors: active), (hover) and (pointer: fine), (width<=1023.9px)'))
      .toBe('mouse: all widths, touch: 0-1440px')
    expect(formatMergedWidths('(min-width: 640px), (min-width: 768px)')).toBe('mouse: 640px+, touch: 640px+')
  })

  it('prints them under the merged part', () => {
    const css = `.a{color:red}@media (min-width:640px){${rule('.a', 3)}}@media (hover:hover){${rule('.h', 3)}}`
    const result = processCssAssets({ 'a.css': css }, { ...resolveSplitOptions({ minSize: 100, media: { mergeSmall: 'strategy' } }), assetsDir: '' })
    expect(formatReport(result.report)).toContain('merged, loaded at mouse: all widths, touch: 640px+')
  })
})

describe('viewport totals', () => {
  it('sorts parts by when they apply', () => {
    expect(getLoadPhase({ strategy: 'blocking' }, true)).toBe('blocking')
    expect(getLoadPhase({ strategy: 'link', media: 'print' }, false)).toBe('low-priority')
    expect(getLoadPhase({ strategy: 'link', media: 'x' }, true)).toBe('blocking')
    expect(getLoadPhase({ strategy: 'js', media: 'x' }, true)).toBe('after-paint')
    expect(getLoadPhase({ strategy: 'js', media: 'x', renderBlocking: true }, true)).toBe('blocking')
    expect(getLoadPhase({ strategy: 'js', media: 'x', renderBlocking: true }, false)).toBe('off')
    expect(getLoadPhase({ strategy: 'js', media: 'x' }, undefined)).toBe('off')
    expect(getLoadPhase({ strategy: 'idle' }, true)).toBe('after-paint')
  })

  it('sums the CSS loaded with the app per viewport', () => {
    const css = {
      'entry.css': '.a{color:red}@media (min-width:1000px){.a{color:blue}}@media (hover:hover){.a:hover{color:green}}@media print{.a{color:black}}',
      'page.css': '@media (min-width:1000px){.p{color:blue}}',
    }
    const options = { ...resolveSplitOptions({ minSize: 0, media: { overrides: [{ match: 'print', strategy: 'link' }, { match: 'width', renderBlocking: true }] } }), assetsDir: '' }
    const result = processCssAssets(css, options)
    const length = (text: string) => text.length
    const [phone, , laptop] = VIEWPORTS
    const source = result.updated['entry.css']!.length
    const width = '@media (min-width:1000px){.a{color:blue}}'.length
    const hover = '@media (hover:hover){.a:hover{color:green}}'.length
    const print = '@media print{.a{color:black}}'.length
    expect(getViewportTotals(result, css, ['entry.css'], phone!, length)).toEqual({ 'blocking': source, 'after-paint': 0, 'low-priority': print, 'off': width + hover })
    expect(getViewportTotals(result, css, ['entry.css'], laptop!, length)).toEqual({ 'blocking': source + width, 'after-paint': hover, 'low-priority': print, 'off': 0 })
    expect(formatViewportSummary(result, css, ['entry.css'])).toMatch(/phone 375px touch\s+\S+ \S+ render-blocking/)
  })
})
