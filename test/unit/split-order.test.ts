import { createGenerator, presetWind3 } from 'unocss'
import { describe, expect, it } from 'vitest'

import { formatForced, formatReport, formatStrategy } from '../../src/build/report'
import { mayOverlap } from '../../src/core/media-query'
import { resolveSplitOptions } from '../../src/core/options'
import type { UserSplitOptions } from '../../src/core/options'
import { processCssAssets } from '../../src/core/process'
import { splitCss } from '../../src/core/split'

const split = (css: string, options: UserSplitOptions = {}) => splitCss(css, resolveSplitOptions({ minSize: 0, ...options }))

/** UnoCSS wind3 output: the shortcuts layer first, then the utilities, each with its own `@media` blocks. */
async function uno(classes: string, shortcuts: Record<string, string> = {}): Promise<string> {
  const generator = await createGenerator({ presets: [presetWind3()], shortcuts })
  const { css } = await generator.generate(classes, { preflights: false, minify: true })
  return css
}

/** A part of about `rules × 25` bytes. */
const big = (query: string, rules = 10) => `@media ${query}{${Array.from({ length: rules }, (_, i) => `.big-${i}{padding:${i}px}`).join('')}}`

describe('mayOverlap', () => {
  it.each([
    ['(width<=767.9px)', '(width>=768px)', false],
    ['(max-width: 767px)', '(min-width: 768px)', false],
    ['(max-width: 768px)', '(min-width: 768px)', true],
    ['(width<768px)', '(width>=768px)', false],
    ['(width<=768px)', '(width>=768px)', true],
    ['(max-width: 47.99em)', '(min-width: 48em)', false],
    ['(width<=767.9px)', '(width>=767.5px)', true],
    ['(400px <= width < 768px)', '(768px <= width)', false],
    ['(hover: hover) and (pointer: fine)', '(hover: none) and (pointer: coarse)', false],
    ['(hover) and (pointer: fine)', '(hover: none)', false],
    ['(forced-colors: active)', '(forced-colors: none)', false],
    ['(prefers-color-scheme: dark)', '(prefers-color-scheme: light)', false],
    ['print', 'screen and (min-width: 768px)', false],
    ['print', '(width>=768px)', true],
    ['only screen and (max-width: 500px)', 'print', false],
    ['not all and (min-width: 768px)', '(min-width: 768px)', true],
    ['(min-width: 768px) and (max-width: 1023.9px)', '(width<=767.9px)', false],
    ['(min-width: 768px) and (max-width: 1023.9px)', '(width>=1024px)', false],
    ['(min-width: 768px) and (max-width: 1023.9px)', '(width<=1023.9px)', true],
    ['(width<=767.9px), (width>=1440px)', '(width>=1024px)', true],
    ['(width<=767.9px), print', '(width>=1024px) and (hover: hover)', true],
    ['(width<=767.9px), screen and (orientation: portrait)', 'screen and (width>=1024px) and (orientation: landscape)', false],
    ['(max-width: 48em)', '(min-width: 769px)', true],
    ['(min-resolution: 2dppx)', '(max-resolution: 1dppx)', true],
    ['(unknown-feature: 1)', '(width>=768px)', true],
    ['garbage ((', '(width>=768px)', true],
  ])('%s / %s: %s', (a, b, expected) => {
    expect(mayOverlap(a, b)).toBe(expected)
    expect(mayOverlap(b, a)).toBe(expected)
  })

  it('treats an array as nested @media (all must match)', () => {
    expect(mayOverlap(['screen', '(width>=768px)'], 'print')).toBe(false)
    expect(mayOverlap(['(width>=768px)', '(width<=1023px)'], ['(width>=1024px)'])).toBe(false)
    expect(mayOverlap(['(width>=768px)'], [])).toBe(true)
  })
})

describe('splitCss: media that never match together (orderCheck)', () => {
  it('keeps a small part in the source when the parts it follows never match with it', () => {
    const css = `${big('(width>=768px)')}@media (width<768px){.b{padding:2px}}`
    const r = split(css, { minSize: 100 })
    expect(r.parts.map(p => p.media)).toEqual(['(width>=768px)'])
    expect(r.kept.map(p => p.media)).toEqual(['(width<768px)'])
    expect(r.forced).toEqual([])
  })

  it('still moves a small part that overrides a part matching at the same widths', () => {
    const css = `${big('(width>=768px)')}@media (width<=1023.9px){.b{padding:2px}}`
    const r = split(css, { minSize: 100 })
    expect(r.parts.map(p => p.media)).toEqual(['(width>=768px)', '(width<=1023.9px)'])
    expect(r.kept).toEqual([])
    expect(r.forced).toEqual([expect.objectContaining({ media: '(width<=1023.9px)', minSize: 100, by: ['@media (width>=768px)'] })])
    expect(r.forced[0]!.size).toBeLessThan(100)
  })

  it('does not cut UnoCSS parts that never match together into segments', async () => {
    const css = await uno('card lt-md:px-2 md:px-6', { card: 'lt-md:p-4 md:p-8' })
    expect(css).toMatch(/max-width: 767\.9px.*min-width: 768px.*max-width: 767\.9px.*min-width: 768px/)
    const r = split(css)
    expect(r.parts.map(p => p.key)).toEqual(['|(max-width: 767.9px)', '|(min-width: 768px)'])
    expect(r.parts.every(p => !p.interleavedWith)).toBe(true)
  })

  it('cuts overlapping UnoCSS parts into segments and says why (regression guard)', async () => {
    // `<lg:` in the shortcut, `md:` after it, `<lg:` again in the utilities: at 800px both apply.
    const css = await uno('card lt-lg:px-8 md:p-6', { card: 'p-2 lt-lg:px-6 md:p-8' })
    const r = split(css)
    expect(r.parts.map(p => p.key)).toEqual(['|(max-width: 1023.9px)', '|(min-width: 768px)', '|(max-width: 1023.9px)#2', '|(min-width: 768px)#2'])
    expect(r.parts[2]!.interleavedWith).toEqual(['@media (min-width: 768px)'])
    expect(r.parts[0]!.interleavedWith).toBeUndefined()
  })

  it('skips cascade conflicts between media that never match together', () => {
    const css = '@media (width>=768px){.a{color:blue}}.x{color:red}@media (width<768px){.a{color:green}}'
    expect(split(css, { media: { exclude: ['(width<768px)'] } }).conflicts).toEqual([])
    const overlapping = css.replace('(width<768px)', '(width<=1023px)')
    expect(split(overlapping, { media: { exclude: ['(width<=1023px)'] } }).conflicts).toHaveLength(1)
  })
})

describe('splitCss: orderCheck selector', () => {
  it('only orders declarations of the same selector, and lists the pairs it reordered', async () => {
    const css = await uno('card lt-lg:px-8 md:p-6', { card: 'p-2 lt-lg:px-6 md:p-8' })
    const property = split(css)
    const selector = split(css, { orderCheck: 'selector' })
    expect(property.parts).toHaveLength(4)
    expect(property.reordered).toEqual([])
    expect(selector.parts.map(p => p.key)).toEqual(['|(max-width: 1023.9px)', '|(min-width: 768px)'])
    expect(selector.reordered).toEqual([{ earlier: '@media (min-width: 768px)', later: '@media (max-width: 1023.9px)' }])
  })

  it('keeps small parts in the source when only other selectors follow them', () => {
    const css = `${big('(width>=768px)')}@media (width<=1023.9px){.b{padding:2px}}`
    const r = split(css, { minSize: 100, orderCheck: 'selector' })
    expect(r.parts.map(p => p.media)).toEqual(['(width>=768px)'])
    expect(r.forced).toEqual([])
    expect(r.reordered).toEqual([{ earlier: '@media (width>=768px)', later: '@media (width<=1023.9px)' }])
  })

  it('still orders rules with the same selector', () => {
    const css = '@media (width>=768px){.a{padding:1px}}@media (width<=1023.9px){.a{padding:2px}}@media (width>=768px){.a{padding:3px}}'
    const r = split(css, { orderCheck: 'selector' })
    expect(r.parts.map(p => p.key)).toEqual(['|(width>=768px)', '|(width<=1023.9px)', '|(width>=768px)#2'])
  })
})

describe('splitCss: auto strategy', () => {
  it('puts interaction-only parts on js and the others on js + renderBlocking', async () => {
    const css = await uno('@hover:bg-red-500 @hover:text-white md:p-6')
    const r = split(css, { media: { strategy: 'auto' } })
    expect(r.parts.map(({ media, strategy, renderBlocking, auto }) => ({ media, strategy, renderBlocking, auto }))).toEqual([
      { media: '(hover: hover) and (pointer: fine)', strategy: 'js', renderBlocking: undefined, auto: 'interaction-only' },
      { media: '(min-width: 768px)', strategy: 'js', renderBlocking: true, auto: 'layout' },
    ])
  })

  it('does not count :not(:hover), escaped class names or at-rules as interaction', () => {
    const auto = (css: string) => split(css, { media: { strategy: 'auto', preload: true } }).parts[0]
    expect(auto('@media (hover:hover){.a:focus-visible{color:red}.b:active,.c:hover{color:blue}}')).toMatchObject({ auto: 'interaction-only', preload: true })
    expect(auto('@media (hover:hover){.a:hover{color:red;.b{color:blue}}}')).toMatchObject({ auto: 'interaction-only' })
    expect(auto('@media (hover:hover){.a:not(:hover){color:red}}')).toMatchObject({ auto: 'layout', renderBlocking: true, preload: true })
    expect(auto('@media (hover:hover){.a:hover,.b{color:red}}')).toMatchObject({ auto: 'layout' })
    expect(auto('@media (hover:hover){.x\\:hover{color:red}}')).toMatchObject({ auto: 'layout' })
    expect(auto('@media (hover:hover){@font-face{font-family:x;src:url(x.woff2)}.a:hover{color:red}}')).toMatchObject({ auto: 'layout' })
  })

  it('applies to overrides, and leaves other strategies alone', () => {
    const css = '@media (hover:hover){.a:hover{color:red}}@media (width>=768px){.a{color:blue}}@media print{.a{color:black}}'
    const r = split(css, { media: { overrides: [{ match: 'print', strategy: 'link' }, { match: /hover|width/, strategy: 'auto' }] } })
    expect(r.parts.map(p => [p.strategy, p.auto ?? null])).toEqual([['js', 'interaction-only'], ['js', 'layout'], ['link', null]])
  })
})

describe('report: forced parts, segments, orderCheck, auto', () => {
  it('formats a forced part', () => {
    expect(formatForced({ media: '(width<=1023.9px)', size: 340, minSize: 4096, by: ['@media (width>=768px)', '@media (hover: hover)'] }))
      .toBe('@media (width<=1023.9px) (340 B < minSize 4.10 kB) moved anyway: it used to override @media (width>=768px), @media (hover: hover), which are moved.')
  })

  it('lists forced parts, segments and reordered pairs in the build report', async () => {
    const css = await uno('card lt-lg:px-8 md:p-6', { card: 'p-2 lt-lg:px-6 md:p-8' })
    const options = { ...resolveSplitOptions({ minSize: 0 }), assetsDir: '_nuxt' }
    const report = formatReport(processCssAssets({ '_nuxt/entry.css': css }, options).report)
    expect(report).toContain('own file: interleaved with @media (min-width: 768px) in the source')

    const forced = processCssAssets({ '_nuxt/entry.css': `${big('(width>=768px)')}@media (width<=1023.9px){.b{padding:2px}}` }, { ...options, minSize: 100 })
    expect(forced.report[0]!.forced).toHaveLength(1)
    expect(formatReport(forced.report)).toMatch(/ℹ minSize.*@media \(width<=1023\.9px\).*moved anyway: it used to override @media \(width>=768px\), which is moved\./)

    const reordered = processCssAssets({ '_nuxt/entry.css': css }, { ...options, orderCheck: 'selector' })
    expect(formatReport(reordered.report)).toContain('⚠ order')
    expect(formatReport(reordered.report)).toContain('@media (min-width: 768px) now loads after @media (max-width: 1023.9px)')
  })

  it('shows the auto reason next to the strategy', () => {
    expect(formatStrategy({ strategy: 'js', renderBlocking: true, auto: 'layout' })).toBe('js, render-blocking, auto: layout')
  })
})

describe('splitCss: mergeSmall viewport', () => {
  // Custom properties: parts that do not override each other.
  const part = (query: string, name: string) => `@media ${query}{.${name}{--${name}-x:1px;--${name}-y:2px;--${name}-z:3px}}`
  const merge = (css: string, mergeSmall: boolean | 'viewport') => split(css, { minSize: 100, media: { mergeSmall, overrides: [] } })

  it('merges only parts that load at the same widths', () => {
    const css = part('(min-width:768px)', 'a') + part('(max-width:767.9px)', 'b') + part('(min-width:48em)', 'c') + part('(max-width:47.99em)', 'd')
    expect(merge(css, true).parts.map(p => p.media)).toEqual(['(min-width: 768px), (max-width: 767.9px), (min-width: 48em), (max-width: 47.99em)'])
    const r = merge(css, 'viewport')
    expect(r.parts.map(p => p.media)).toEqual(['(min-width: 768px), (min-width: 48em)', '(max-width: 767.9px), (max-width: 47.99em)'])
    expect(r.parts.every(p => p.merged)).toBe(true)
    expect(r.kept).toEqual([])
  })

  it('merges hover queries written differently, and parts that match no regular screen', () => {
    const css = part('(hover:hover) and (pointer:fine)', 'a') + part('(hover) and (pointer:fine)', 'b')
      + part('(forced-colors:active)', 'c') + part('(prefers-reduced-motion:reduce)', 'd') + part('(max-width:1440px)', 'e')
    const r = merge(css, 'viewport')
    expect(r.parts.map(p => p.media)).toEqual(['(hover: hover) and (pointer: fine), (hover) and (pointer: fine)', '(forced-colors: active), (prefers-reduced-motion: reduce)'])
    expect(r.kept.map(p => p.media)).toEqual(['(max-width: 1440px)'])
  })

  it('does not merge parts whose query uses an unknown feature', () => {
    const css = part('(scan:interlace)', 'a') + part('(scan:progressive)', 'b') + part('(min-width:768px)', 'c')
    const r = merge(css, 'viewport')
    expect(r.parts).toEqual([])
    expect(r.kept.map(p => p.media)).toEqual(['(scan: interlace)', '(scan: progressive)', '(min-width: 768px)'])
  })
})
