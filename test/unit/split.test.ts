import { describe, expect, it } from 'vitest'

import { resolveSplitOptions } from '../../src/core/options'
import type { UserSplitOptions } from '../../src/core/options'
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

  it('collects layers declared by @import', () => {
    const r = split('@import url(a.css) layer(vendor);@layer app{.a{color:red}}', { layers: true })
    expect(r.layerOrder).toEqual(['vendor', 'app'])
    expect(r.css).toBe('@layer vendor, app;@import url(a.css) layer(vendor);')
  })

  it('leaves anonymous layers in place', () => {
    const r = split('@layer{.a{color:red}}@layer named{.b{color:red}}', { layers: true })
    expect(r.parts.map(p => p.key)).toEqual(['named|'])
    expect(r.css).toBe('@layer named;@layer{.a{color:red}}')
    expect(r.warnings.some(w => w.includes('anonymous'))).toBe(true)
  })

  it('splits a layer nested in a media query by layer and media', () => {
    const r = split('@media (min-width:1000px){@layer ui{.a{color:blue}}}', { layers: true })
    expect(r.parts.map(p => p.key)).toEqual(['ui|(min-width: 1000px)'])
    expect(r.parts[0]!.css).toBe('@media (min-width:1000px){@layer ui{.a{color:blue}}}')
    expect(r.warnings.some(w => w.includes('conditional'))).toBe(true)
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
    const r = split('@media (a){.a{color:blue}}@media (b){.a{color:red}}@media (a){.a{color:green}}')
    // part (a) is loaded before part (b), so the last (a) rule loses against (b)
    expect(r.conflicts.map(c => [c.movedTo, c.overriddenBy])).toEqual([['@media (b)', '@media (a)']])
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
    // components: (a) (b) (a) (b) with the same property both ways
    const r = split('@media (a){.c1{color:red}}@media (b){.c1{color:blue}}@media (a){.c2{color:red}}@media (b){.c2{color:blue}}')
    expect(r.parts.map(p => p.media)).toEqual(['(a)', '(b)'])
  })

  it('ignores declarations of other layers and other importance', () => {
    const css = '@media (b){.x{color:red!important}}@media (a){.y{color:blue}}@layer l{@media (b){.z{margin:0}}}'
    expect(split(css).parts.map(p => p.media)).toEqual(['(b)', '(a)'])
  })
})
