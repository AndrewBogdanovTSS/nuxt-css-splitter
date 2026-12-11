import postcss from 'postcss'
import { describe, expect, it } from 'vitest'

import { findCascadeConflicts } from '../../src/core/cascade'
import { getSizeLimit, resolveSplitOptions } from '../../src/core/options'
import type { UserSplitOptions } from '../../src/core/options'
import { measureSize } from '../../src/core/size'
import { splitCss } from '../../src/core/split'

const split = (css: string, options: UserSplitOptions = {}) => splitCss(css, resolveSplitOptions({ minSize: 0, ...options }))

describe('splitCss: media', () => {
  it('extracts top-level media queries', () => {
    const r = split('.a{color:red}@media (min-width:1000px){.a{color:blue}}')
    expect(r.css).toBe('.a{color:red}')
    expect(r.parts).toEqual([
      { key: '|(min-width: 1000px)', media: '(min-width: 1000px)', strategy: 'js', css: '@media (min-width:1000px){.a{color:blue}}' },
    ])
  })

  it('merges equal queries of one file into one part, keeping the order', () => {
    const r = split('@media (width>=1000px){.a{color:blue}}.b{color:red}@media (width>=1000px){.b{color:green}}')
    expect(r.css).toBe('.b{color:red}')
    expect(r.parts).toHaveLength(1)
    expect(r.parts[0]!.css).toBe('@media (width>=1000px){.a{color:blue}}@media (width>=1000px){.b{color:green}}')
  })

  it('treats a media query list as one key (no duplication by comma)', () => {
    const r = split('@media (min-width:1000px), print{.a{color:blue}}')
    expect(r.parts).toHaveLength(1)
    expect(r.parts[0]!.media).toBe('(min-width: 1000px), print')
  })

  it('normalizes whitespace of queries', () => {
    const r = split('@media   (min-width : 1000px){.a{color:blue}}@media (min-width:1000px){.b{color:blue}}')
    expect(r.parts).toHaveLength(1)
  })

  it('keeps parts smaller than minSize in place', () => {
    const css = '.a{color:red}@media (min-width:1000px){.a{color:blue}}@media (min-width:2000px){.a{color:green;background:white;border:1px solid red;padding:20px;margin:0 auto;display:flex}}'
    const r = splitCss(css, resolveSplitOptions({ minSize: 100 }))
    expect(r.css).toBe('.a{color:red}@media (min-width:1000px){.a{color:blue}}')
    expect(r.parts.map(p => p.media)).toEqual(['(min-width: 2000px)'])
  })

  it('lists the parts kept because of minSize', () => {
    const css = '.a{color:red}@media (min-width:1000px){.a{color:blue}}@media print{.a{color:black;background:white;border:1px solid red;padding:20px;margin:0 auto}}'
    const r = splitCss(css, resolveSplitOptions({ minSize: 60 }))
    expect(r.parts.map(p => p.media)).toEqual(['print'])
    expect(r.kept).toEqual([{ media: '(min-width: 1000px)', strategy: 'js', size: 41, minSize: 60 }])
  })

  it('does not list small parts that are merged or extracted to keep the cascade', () => {
    const merged = splitCss('@media (min-width:1000px){.a{color:blue}}@media (min-width:2000px){.b{color:blue}}', resolveSplitOptions({ minSize: 60, media: { mergeSmall: 'strategy' } }))
    expect(merged.parts).toHaveLength(1)
    expect(merged.kept).toEqual([])

    const nothing = splitCss('@media (min-width:1000px){.a{color:blue}}', resolveSplitOptions({ minSize: 1000 }))
    expect(nothing.parts).toEqual([])
    expect(nothing.kept).toHaveLength(1)
  })

  it('keeps the @supports wrapper of a nested media query', () => {
    const r = split('@supports (display:grid){.a{display:grid}@media (min-width:1000px){.a{gap:10px}}}')
    expect(r.css).toBe('@supports (display:grid){.a{display:grid}}')
    expect(r.parts[0]!.css).toBe('@supports (display:grid){@media (min-width:1000px){.a{gap:10px}}}')
  })

  it('keeps the selector of a media query nested in a style rule (CSS nesting)', () => {
    const r = split('.a{color:red;@media (min-width:1000px){color:blue}}')
    expect(r.css).toBe('.a{color:red}')
    expect(r.parts[0]!.css).toBe('.a{@media (min-width:1000px){color:blue}}')
  })

  it('removes wrappers that became empty', () => {
    const r = split('@supports (display:grid){@media (min-width:1000px){.a{gap:10px}}}.b{color:red}')
    expect(r.css).toBe('.b{color:red}')
  })

  it('only splits on the outermost media query', () => {
    const r = split('@media screen{@media (min-width:1000px){.a{color:blue}}}')
    expect(r.parts).toHaveLength(1)
    expect(r.parts[0]!.media).toBe('screen')
    expect(r.parts[0]!.css).toBe('@media screen{@media (min-width:1000px){.a{color:blue}}}')
  })

  it('moves @keyframes and @font-face that live inside a media query with it', () => {
    const r = split('@media (min-width:1000px){@keyframes k{from{opacity:0}to{opacity:1}}.a{animation:k 1s}}')
    expect(r.css).toBe('')
    expect(r.parts[0]!.css).toContain('@keyframes k')
  })

  it('never moves @charset, @import and @layer statements', () => {
    const r = split('@charset "utf-8";@import url(x.css);.a{color:red}@media (min-width:1000px){.a{color:blue}}')
    expect(r.css).toBe('@charset "utf-8";@import url(x.css);.a{color:red}')
  })

  it('respects include / exclude', () => {
    const css = '@media (min-width:1000px){.a{color:blue}}@media (prefers-color-scheme:dark){.a{color:white}}'
    expect(split(css, { media: { exclude: ['prefers-color-scheme'] } }).parts.map(p => p.media)).toEqual(['(min-width: 1000px)'])
    expect(split(css, { media: { include: [/dark/] } }).parts.map(p => p.media)).toEqual(['(prefers-color-scheme: dark)'])
  })

  it('uses strategy overrides (print → link by default)', () => {
    const r = split('@media print{.a{color:black}}@media (min-width:1000px){.a{color:blue}}')
    expect(r.parts.map(p => [p.media, p.strategy])).toEqual([['print', 'link'], ['(min-width: 1000px)', 'js']])
    const r2 = split('@media (min-width:1000px){.a{color:blue}}', { media: { strategy: 'link' } })
    expect(r2.parts[0]!.strategy).toBe('link')
  })

  it('does nothing when media splitting is disabled', () => {
    const css = '@media (min-width:1000px){.a{color:blue}}'
    expect(split(css, { media: false }).css).toBe(css)
  })

  it('keeps formatting of non-minified css', () => {
    const css = `.a {
  color: red;
}

@media (min-width: 1000px) {
  .a {
    color: blue;
  }
}
`
    const r = split(css)
    expect(r.css.trim()).toBe('.a {\n  color: red;\n}')
    expect(r.parts[0]!.css).toBe('@media (min-width: 1000px) {\n  .a {\n    color: blue;\n  }\n}')
  })
})

describe('splitCss: media inside cascade layers', () => {
  it('keeps the layer wrapper and declares the layer order at the top', () => {
    const r = split('@layer base{.a{color:red}@media (min-width:1000px){.a{color:blue}}}@layer utilities{.b{color:red}}')
    expect(r.css).toBe('@layer base, utilities;@layer base{.a{color:red}}@layer utilities{.b{color:red}}')
    expect(r.parts[0]!.css).toBe('@layer base{@media (min-width:1000px){.a{color:blue}}}')
  })

  it('declares the order even when the layer block became empty', () => {
    const r = split('@layer base{@media (min-width:1000px){.a{color:blue}}}@layer utilities{.b{color:red}}')
    expect(r.css).toBe('@layer base, utilities;@layer utilities{.b{color:red}}')
  })

  it('does not duplicate an equal order statement', () => {
    const r = split('@layer base, utilities;@layer base{@media (min-width:1000px){.a{color:blue}}}@layer utilities{.b{color:red}}')
    expect(r.css).toBe('@layer base, utilities;@layer utilities{.b{color:red}}')
  })

  it('does not touch the layer order when only unlayered content is moved', () => {
    const r = split('@layer base{.a{color:red}}@media (min-width:1000px){.a{color:blue}}')
    expect(r.css).toBe('@layer base{.a{color:red}}')
  })

  it('never extracts media queries from anonymous layers', () => {
    const r = split('@layer{@media (min-width:1000px){.a{color:blue}}}')
    expect(r.parts).toEqual([])
    expect(r.warnings[0]).toMatch(/anonymous/)
  })

  it('keeps anonymous layers nested in a media query in place', () => {
    const r = split('@media (min-width:1000px){.a{color:blue}@layer{.b{color:red}}}')
    expect(r.css).toBe('@media (min-width:1000px){@layer{.b{color:red}}}')
    expect(r.parts[0]!.css).toBe('@media (min-width:1000px){.a{color:blue}}')
  })

  it('places the order statement after @charset', () => {
    const r = split('@charset "utf-8";@layer a{@media print{.a{color:blue}}}')
    expect(r.css).toBe('@charset "utf-8";@layer a;')
  })
})

describe('splitCss: cascade layers', () => {
  const tw = '@layer theme, base, components, utilities;'
    + '@layer theme{:root{--c:red}}'
    + '@layer base{*{box-sizing:border-box}}'
    + '.x{color:red}'
    + '@layer utilities{.p-1{padding:4px}@media (width>=40rem){.sm\\:p-2{padding:8px}}}'

  it('extracts every top-level layer with split: all', () => {
    const r = split(tw, { layers: true })
    expect(r.css).toBe('@layer theme, base, components, utilities;.x{color:red}')
    expect(r.parts.map(p => [p.key, p.strategy])).toEqual([
      ['theme|', 'blocking'],
      ['base|', 'blocking'],
      ['utilities|', 'blocking'],
      ['utilities|(width>=40rem)', 'js'],
    ])
    expect(r.parts[2]!.css).toBe('@layer utilities{.p-1{padding:4px}}')
    expect(r.parts[3]!.css).toBe('@layer utilities{@media (width>=40rem){.sm\\:p-2{padding:8px}}}')
  })

  it('keeps media inside the layer file when combineWithMedia is off', () => {
    const r = split(tw, { layers: { combineWithMedia: false } })
    expect(r.parts.map(p => p.key)).toEqual(['theme|', 'base|', 'utilities|'])
    expect(r.parts[2]!.css).toBe('@layer utilities{.p-1{padding:4px}@media (width>=40rem){.sm\\:p-2{padding:8px}}}')
  })

  it('extracts only the listed layers', () => {
    const r = split(tw, { layers: { split: ['theme', 'base'] } })
    expect(r.parts.map(p => p.key)).toEqual(['theme|', 'base|', '|(width>=40rem)'])
    expect(r.css).toBe('@layer theme, base, components, utilities;.x{color:red}@layer utilities{.p-1{padding:4px}}')
  })

  it('accepts an array of layers as a shorthand for split', () => {
    expect(resolveSplitOptions({ layers: ['theme', 'base'] }).layers)
      .toEqual(resolveSplitOptions({ layers: { split: ['theme', 'base'] } }).layers)
    const r = split(tw, { layers: ['base'] })
    expect(r.parts.map(p => p.key)).toEqual(['base|', '|(width>=40rem)'])
  })

  it('groups layers into one file', () => {
    const r = split(tw, { media: false, layers: { split: { stable: ['theme', 'base'] }, strategies: { stable: 'async' } } })
    expect(r.parts.map(p => [p.key, p.strategy])).toEqual([['stable|', 'async']])
    expect(r.parts[0]!.css).toBe('@layer theme{:root{--c:red}}@layer base{*{box-sizing:border-box}}')
  })

  it('handles nested layers and dotted names', () => {
    const css = '@layer base{@layer reset{*{margin:0}}.a{color:red}}@layer base.typography{h1{font-size:2em}}'
    const all = split(css, { layers: true })
    expect(all.layerOrder).toEqual(['base', 'base.reset', 'base.typography'])
    expect(all.parts.map(p => p.key)).toEqual(['base|'])

    const reset = split(css, { layers: { split: ['base.reset'] } })
    expect(reset.parts.map(p => p.key)).toEqual(['base.reset|'])
    expect(reset.parts[0]!.css).toBe('@layer base{@layer reset{*{margin:0}}}')
    expect(reset.css).toBe('@layer base, base.reset, base.typography;@layer base{.a{color:red}}@layer base.typography{h1{font-size:2em}}')
  })

  it('gives a sublayer the group of its most specific selector', () => {
    const css = '@layer base{@layer reset{*{margin:0}}.a{color:red}}@layer base.typography{h1{font-size:2em}}'
    const r = split(css, { layers: { split: { base: ['base'], reset: ['base.reset'] }, strategies: { reset: 'idle' } } })
    expect(r.parts.map(p => [p.key, p.strategy, p.css])).toEqual([
      ['reset|', 'idle', '@layer base{@layer reset{*{margin:0}}}'],
      ['base|', 'blocking', '@layer base{.a{color:red}}@layer base.typography{h1{font-size:2em}}'],
    ])
    expect(r.css).toBe('@layer base, base.reset, base.typography;')
  })

  it('collects layers declared by @import', () => {
    const r = split('@import url(a.css) layer(vendor);@layer app{.a{color:red}}', { layers: true })
    expect(r.layerOrder).toEqual(['vendor', 'app'])
    expect(r.css).toBe('@layer vendor, app;@import url(a.css) layer(vendor);')
  })

  it('leaves anonymous layers in place', () => {
    const r = split('@layer named{.b{color:red}}@layer{.a{color:red}}', { layers: true })
    expect(r.parts.map(p => p.key)).toEqual(['named|'])
    expect(r.css).toBe('@layer named;@layer{.a{color:red}}')
    expect(r.warnings).toEqual([])
  })

  it('moves no layered content when an anonymous layer comes before a named one', () => {
    // `@layer named;` at the top would put `named` before the anonymous layer.
    const css = '@layer{.a{color:red}}@layer named{.a{color:blue}}@media (min-width:1000px){.b{color:red}@layer named{.c{color:red}}}'
    const r = split(css, { layers: true })
    expect(r.parts.map(p => [p.key, p.css])).toEqual([['|(min-width: 1000px)', '@media (min-width:1000px){.b{color:red}}']])
    expect(r.css).toBe('@layer{.a{color:red}}@layer named{.a{color:blue}}@media (min-width:1000px){@layer named{.c{color:red}}}')
    expect(r.warnings).toEqual(['Layered content is not moved: the anonymous cascade layer before "named".'])
  })

  it('moves no layered content when a layer is first declared inside a conditional rule', () => {
    // Below 2000px `b` comes first; `@layer a, b;` at the top would put `a` first everywhere.
    const css = '@media (min-width:2000px){@layer a{.x{color:green}}}@layer b{.x{color:red}}@layer a{.x{color:green}}'
    const r = split(css, { layers: true })
    expect(r.parts).toEqual([])
    expect(r.css).toBe(css)
    expect(r.warnings).toEqual(['Layered content is not moved: the cascade layer "a" is first declared inside a conditional rule.'])
  })

  it('splits a layer nested in a media query by layer and media', () => {
    const r = split('@layer ui;@media (min-width:1000px){@layer ui{.a{color:blue}}}', { layers: true })
    expect(r.parts.map(p => p.key)).toEqual(['ui|(min-width: 1000px)'])
    expect(r.parts[0]!.css).toBe('@media (min-width:1000px){@layer ui{.a{color:blue}}}')
    expect(r.warnings).toEqual([])
  })
})

describe('splitCss: cascade check', () => {
  it('reports a moved rule that used to be overridden by a later rule', () => {
    const r = split('@media (min-width:1000px){.a{color:blue}}.a{color:red;margin:0}')
    expect(r.conflicts).toEqual([
      { selector: '.a', property: 'color', movedTo: '@media (min-width: 1000px)', overriddenBy: 'the source file' },
    ])
  })

  it('ignores the mobile-first order, other properties, other layers and other importance', () => {
    expect(split('.a{color:red}@media (min-width:1000px){.a{color:blue}}').conflicts).toEqual([])
    expect(split('@media (min-width:1000px){.a{color:blue}}.a{margin:0}').conflicts).toEqual([])
    expect(split('@media (min-width:1000px){.a{color:blue!important}}.a{color:red}').conflicts).toEqual([])
    expect(split('@layer x{@media (min-width:1000px){.a{color:blue}}}.a{color:red}').conflicts).toEqual([])
  })

  it('reports parts loaded in another order than they appeared in', () => {
    // A cycle that is left when segments are not split (only possible through the checker itself).
    const root = postcss.parse('@media (a){.a{color:blue}}@media (b){.a{color:red}}')
    const keys = new Map(root.nodes.map((node, i) => [node, i === 0 ? '|(a)' : '|(b)']))
    expect(findCascadeConflicts(root, node => keys.get(node), ['|(b)', '|(a)']).map(c => [c.movedTo, c.overriddenBy]))
      .toEqual([['@media (a)', '@media (b)']])
  })

  it('can be turned off', () => {
    const r = splitCss('@media (min-width:1000px){.a{color:blue}}.a{color:red}', { ...resolveSplitOptions({ minSize: 0 }), cascadeCheck: false })
    expect(r.conflicts).toEqual([])
  })
})

describe('splitCss: order of parts', () => {
  it('loads a part after the parts whose declarations it used to override', () => {
    // UnoCSS (preset-wind3): a shortcut with an `md:` variant comes before the `sm:` utilities
    const css = '@media (min-width:768px){.card{padding:2rem}}'
      + '@media print{.print\\:bg-white{background-color:white}}'
      + '@media (min-width:640px){.sm\\:text-3xl{font-size:1.875rem}}'
      + '@media (min-width:768px){.md\\:bg-blue{background-color:blue}.md\\:text-lg{font-size:1.125rem}}'
      + '@media (min-width:1536px){.\\32xl\\:bg-red{background-color:red}}'
    const r = split(css)
    expect(r.parts.map(p => p.media)).toEqual(['print', '(min-width: 640px)', '(min-width: 768px)', '(min-width: 1536px)'])
  })

  it('treats longhands and shorthands as one property family', () => {
    const r = split('@media (b){.x{padding:1px}}@media (a){.y{padding-top:2px}}@media (b){.z{color:red}}')
    expect(r.parts.map(p => p.media)).toEqual(['(b)', '(a)'])
    const r2 = split('@media (b){.x{color:red}}@media (a){.y{padding-top:2px}}@media (b){.z{padding:1px}}')
    expect(r2.parts.map(p => p.media)).toEqual(['(a)', '(b)'])
  })

  it('keeps the first appearance order for independent or interleaved parts', () => {
    expect(split('@media (b){.x{color:red}}@media (a){.y{margin:0}}').parts.map(p => p.media)).toEqual(['(b)', '(a)'])
  })

  describe('interleaved parts', () => {
    it('splits parts that interleave both ways into segments', () => {
      // An element with `x y z` is green: `(min-width: 640px)` is loaded before and after `(min-width: 768px)`.
      const r = split('@media (min-width:640px){.x{color:blue}}@media (min-width:768px){.y{color:red}}@media (min-width:640px){.z{color:green}}')
      expect(r.css).toBe('')
      expect(r.parts.map(p => [p.key, p.css])).toEqual([
        ['|(min-width: 640px)', '@media (min-width:640px){.x{color:blue}}'],
        ['|(min-width: 768px)', '@media (min-width:768px){.y{color:red}}'],
        ['|(min-width: 640px)#2', '@media (min-width:640px){.z{color:green}}'],
      ])
      expect(r.parts.map(p => p.media)).toEqual(['(min-width: 640px)', '(min-width: 768px)', '(min-width: 640px)'])
      expect(r.conflicts).toEqual([])
    })

    it('keeps the runs that do not need a segment together', () => {
      const r = split('@media (a){.x{color:red}}@media (b){.y{color:blue}}@media (a){.z{color:green}}@media (c){.m{margin:0}}@media (a){.w{gap:0}}')
      expect(r.parts.map(p => p.key)).toEqual(['|(a)', '|(b)', '|(a)#2', '|(c)'])
      expect(r.parts[2]!.css).toBe('@media (a){.z{color:green}}@media (a){.w{gap:0}}')
    })

    it('splits every part of a cycle', () => {
      const r = split('@media (a){.c1{color:red}}@media (b){.c1{color:blue}}@media (a){.c2{color:red}}@media (b){.c2{color:blue}}')
      expect(r.parts.map(p => p.key)).toEqual(['|(a)', '|(b)', '|(a)#2', '|(b)#2'])
    })
  })

  it('ignores declarations of other layers and other importance', () => {
    const css = '@media (b){.x{color:red!important}}@media (a){.y{color:blue}}@layer l{@media (b){.z{margin:0}}}'
    expect(split(css).parts.map(p => p.media)).toEqual(['(b)', '(a)'])
  })
})

describe('size limits', () => {
  const rule = (selector: string, n = 1, prefix = 'v') => `${selector}{${Array.from({ length: n }, (_, i) => `--${prefix}${i}:${i}px`).join(';')}}`

  it('measures the part file, wrappers included', () => {
    const css = '@supports (display:grid){@media (min-width:1000px){.a{gap:1px}}}'
    const part = '@supports (display:grid){@media (min-width:1000px){.a{gap:1px}}}'
    expect(split(css, { minSize: part.length }).parts).toHaveLength(1)
    expect(split(css, { minSize: part.length + 1 }).parts).toHaveLength(0)
  })

  it('measures UTF-8 bytes', () => {
    const css = '@media print{.a::before{content:"ёё"}}'
    expect(split(css, { minSize: css.length + 2 }).parts).toHaveLength(1)
    expect(split(css, { minSize: css.length + 3 }).parts).toHaveLength(0)
  })

  it('measures the gzip size with sizeUnit: gzip', () => {
    const css = `@media print{${rule('.a', 50)}}`
    const gzip = measureSize(css, 'gzip')
    expect(gzip).toBeLessThan(css.length)
    expect(split(css, { minSize: gzip, sizeUnit: 'gzip' }).parts).toHaveLength(1)
    expect(split(css, { minSize: gzip + 1, sizeUnit: 'gzip' }).parts).toHaveLength(0)
  })

  it('resolves limits: function, then axis, then top-level number', () => {
    const options = resolveSplitOptions({
      minSize: part => part.media === 'print' ? 1 : undefined,
      media: { minSize: 50 },
      layers: { minSize: 500, maxSize: 0 },
      maxSize: 1000,
    })
    expect(getSizeLimit('minSize', { media: 'print' }, options)).toBe(1)
    expect(getSizeLimit('minSize', { media: '(min-width: 1px)' }, options)).toBe(50)
    expect(getSizeLimit('minSize', { layer: 'base', media: 'print' }, options)).toBe(1)
    expect(getSizeLimit('minSize', { layer: 'base' }, options)).toBe(500)
    expect(getSizeLimit('maxSize', { media: 'print' }, options)).toBe(1000)
    expect(getSizeLimit('maxSize', { layer: 'base' }, options)).toBe(Number.POSITIVE_INFINITY)
    expect(getSizeLimit('minSize', {}, resolveSplitOptions({ minSize: () => undefined }))).toBe(1024)
  })

  it('applies media and layer minSize separately', () => {
    const css = `@layer base{${rule('.b', 3)}}@media print{${rule('.p', 3)}}`
    const r = split(css, { layers: { minSize: 1000 }, media: { minSize: 0 } })
    expect(r.parts.map(p => p.key)).toEqual(['|print'])
    expect(r.css).toContain('@layer base')
  })

  describe('small parts that override extracted parts', () => {
    const sm = `@media (min-width:640px){.sm\\:p-4{padding:16px}${Array.from({ length: 20 }, (_, i) => `.sm\\:m-${i}{margin:${i}px}`).join('')}}`
    const lg = '@media (min-width:1024px){.lg\\:p-8{padding:32px}}'

    it('extracts a small part that overrides an extracted part', () => {
      // `lg:p-8` in the source would load before `sm:p-4` and lose.
      const r = split(`.p-1{padding:1px}${sm}${lg}`, { minSize: 200 })
      expect(r.css).toBe('.p-1{padding:1px}')
      expect(r.parts.map(p => p.media)).toEqual(['(min-width: 640px)', '(min-width: 1024px)'])
    })

    it('keeps a small part that is overridden by an extracted part', () => {
      const r = split(`.p-1{padding:1px}${lg}${sm}`, { minSize: 200 })
      expect(r.css).toBe(`.p-1{padding:1px}${lg}`)
      expect(r.parts.map(p => p.media)).toEqual(['(min-width: 640px)'])
    })

    it('follows chains of small parts', () => {
      // `xl` only overrides `lg` (gap), which is extracted because it overrides `sm` (padding).
      const lgGap = '@media (min-width:1024px){.lg\\:p-8{padding:32px;gap:8px}}'
      const xl = '@media (min-width:1280px){.xl\\:gap-12{gap:48px}}'
      const r = split(`.p-1{padding:1px}${sm}${lgGap}${xl}`, { minSize: 200 })
      expect(r.css).toBe('.p-1{padding:1px}')
      expect(r.parts.map(p => p.media)).toEqual(['(min-width: 640px)', '(min-width: 1024px)', '(min-width: 1280px)'])
    })

    it('ignores other properties and other layers', () => {
      const r = split(`${sm}@media (min-width:1024px){.lg\\:gap-8{gap:32px}}@layer u{${lg}}`, { minSize: 200 })
      expect(r.parts.map(p => p.media)).toEqual(['(min-width: 640px)'])
    })
  })

  describe('media.mergeSmall', () => {
    const css = [
      '.a{color:red}',
      `@media (min-width:640px){${rule('.a', 2)}}`,
      `@media (min-width:768px){${rule('.a', 2)}}`,
      `@media (min-width:1024px){${rule('.a', 40)}}`,
      // Other properties: `print` does not override the `min-width` parts.
      `@media print{${rule('.a', 2, 'p')}}`,
    ].join('')

    it('merges small media parts into one part loaded on any of their queries', () => {
      const r = split(css, { minSize: 100, media: { mergeSmall: 'strategy', overrides: [] } })
      expect(r.css).toBe('.a{color:red}')
      expect(r.parts.map(p => p.media)).toEqual(['(min-width: 640px), (min-width: 768px), print', '(min-width: 1024px)'])
      expect(r.parts[0]!.css).toBe(`@media (min-width:640px){${rule('.a', 2)}}@media (min-width:768px){${rule('.a', 2)}}@media print{${rule('.a', 2, 'p')}}`)
      expect(r.parts[0]!.strategy).toBe('js')
    })

    it('does not merge parts of different load strategies', () => {
      const r = split(css, { minSize: 80, media: { mergeSmall: 'strategy' } })
      // `print` is loaded by `link`, alone it is too small and stays.
      expect(r.parts.map(p => p.media)).toEqual(['(min-width: 640px), (min-width: 768px)', '(min-width: 1024px)'])
      expect(r.css).toContain('@media print')
    })

    it('keeps the parts in the source when the merged part is still too small', () => {
      const r = split(css, { minSize: 1000, media: { mergeSmall: 'strategy', overrides: [] } })
      expect(r.parts).toHaveLength(0)
      expect(r.css).toBe(css)
    })

    it('passes merged parts to the minSize function', () => {
      const seen: string[] = []
      split(css, { minSize: (part) => {
        if (part.merged)
          seen.push(part.media!)
        return 100
      }, media: { mergeSmall: 'strategy', overrides: [] } })
      expect(seen).toEqual(['(min-width: 640px), (min-width: 768px), print'])
    })

    it('merges per layer group', () => {
      const layered = `@layer u{@media (min-width:1px){${rule('.a', 2)}}@media (min-width:2px){${rule('.a', 2)}}}@media (min-width:3px){${rule('.a', 2)}}@media (min-width:4px){${rule('.a', 2)}}`
      const r = split(layered, { minSize: 70, layers: true, media: { mergeSmall: 'strategy' } })
      expect(r.parts.map(p => [p.layer, p.media])).toEqual([
        ['u', '(min-width: 1px), (min-width: 2px)'],
        [undefined, '(min-width: 3px), (min-width: 4px)'],
      ])
    })

    it('orders the merged part with the other parts', () => {
      // `md` (big) overrides `sm` (small, merged), so the merged part is loaded first.
      const r = split(`@media (min-width:640px){.a{padding:1px}}@media print{.b{padding:1px}}@media (min-width:768px){.a{padding:2px}${rule('.c', 20)}}`, { minSize: 60, media: { mergeSmall: 'strategy', overrides: [] } })
      expect(r.parts.map(p => p.media)).toEqual(['(min-width: 640px), print', '(min-width: 768px)'])
    })
  })

  describe('maxSize', () => {
    it('splits a big part into chunks of about the same size, in order', () => {
      const rules = Array.from({ length: 10 }, (_, i) => rule(`.a${i}`, 5)).join('')
      const css = `.x{color:red}@media (min-width:1000px){${rules}}`
      const r = split(css, { maxSize: 250 })
      expect(r.css).toBe('.x{color:red}')
      expect(r.parts.length).toBeGreaterThan(1)
      r.parts.forEach((part, index) => {
        expect(part.key).toBe('|(min-width: 1000px)')
        expect(part.media).toBe('(min-width: 1000px)')
        expect(part.chunk).toEqual([index + 1, r.parts.length])
        expect(part.css.startsWith('@media (min-width:1000px){')).toBe(true)
        expect(part.css.length).toBeLessThanOrEqual(250)
      })
      // Every rule exactly once, in the source order.
      const joined = r.parts.map(p => p.css).join('')
      expect(joined.match(/\.a\d/g)).toEqual(Array.from({ length: 10 }, (_, i) => `.a${i}`))
    })

    it('never splits a single rule', () => {
      const r = split(`@media print{${rule('.a', 50)}}`, { maxSize: 10 })
      expect(r.parts).toHaveLength(1)
      expect(r.parts[0]!.chunk).toBeUndefined()
    })

    it('keeps the wrappers of every chunk', () => {
      const rules = Array.from({ length: 6 }, (_, i) => rule(`.a${i}`, 5)).join('')
      const r = split(`@layer base{@supports (display:grid){${rules}}}`, { layers: { maxSize: 200 } })
      expect(r.parts.length).toBeGreaterThan(1)
      for (const part of r.parts)
        expect(part.css).toMatch(/^@layer base\{@supports \(display:grid\)\{/)
      expect(r.css).toBe('@layer base;')
    })

    it('uses the gzip size with sizeUnit: gzip', () => {
      // Poorly compressible content: pseudo-random values.
      let seed = 1
      const random = () => (seed = seed * 48271 % 2147483647).toString(36)
      const rules = Array.from({ length: 60 }, (_, i) => `.item-${i}{--offset-x:${random()};--offset-y:${random()}}`).join('')
      const css = `@media print{${rules}}`
      expect(measureSize(css, 'gzip')).toBeGreaterThan(600)
      const r = split(css, { maxSize: 300, sizeUnit: 'gzip' })
      expect(r.parts.length).toBeGreaterThan(1)
      // Fewer chunks than with the same limit in bytes.
      expect(r.parts.length).toBeLessThan(split(css, { maxSize: 300 }).parts.length)
      for (const part of r.parts)
        expect(measureSize(part.css, 'gzip')).toBeLessThanOrEqual(300)
    })
  })
})
