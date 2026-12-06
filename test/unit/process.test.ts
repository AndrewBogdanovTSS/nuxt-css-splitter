import { describe, expect, it } from 'vitest'

import { getPartFileName, slugify } from '../../src/core/naming'
import { resolveSplitOptions } from '../../src/core/options'
import { processCssAssets } from '../../src/core/process'

const options = { ...resolveSplitOptions({ minSize: 0, layers: true }), assetsDir: '_nuxt' }

describe('naming', () => {
  it('slugifies media queries', () => {
    expect(slugify('(width>=1000px)')).toBe('w-gte-1000px')
    expect(slugify('screen and (min-width: 1000px)')).toBe('screen-and-w-gte-1000px')
    expect(slugify('(prefers-color-scheme: dark)')).toBe('prefers-color-scheme-dark')
    expect(slugify('print')).toBe('print')
  })

  it('names media parts after the source and the content', () => {
    const name = getPartFileName('_nuxt/entry.Bmnl9JM7.css', { media: '(width>=1000px)', css: 'a' })
    expect(name).toMatch(/^_nuxt\/entry\.w-gte-1000px\.[\dA-Za-z]{8}\.css$/)
    expect(getPartFileName('_nuxt/entry.OTHERHASH.css', { media: '(width>=1000px)', css: 'a' })).toBe(name.replace('Bmnl9JM7', 'OTHERHASH'))
  })

  it('names layer parts without the source name', () => {
    expect(getPartFileName('_nuxt/entry.X.css', { layer: 'base', css: 'a' }))
      .toBe(getPartFileName('_nuxt/pages.Y.css', { layer: 'base', css: 'a' }))
    expect(getPartFileName('entry.css', { layer: 'base', css: 'a' })).toMatch(/^layer\.base\.\w{8}\.css$/)
  })
})

describe('processCssAssets', () => {
  it('builds updated files, emitted files and the manifest', () => {
    const result = processCssAssets({
      '_nuxt/entry.A.css': '.a{color:red}@media (min-width:1000px){.a{color:blue}}',
      '_nuxt/plain.B.css': '.b{color:red}',
    }, options)

    expect(result.updated).toEqual({ '_nuxt/entry.A.css': '.a{color:red}' })
    const [file] = Object.keys(result.emitted)
    expect(result.emitted[file!]).toBe('@media (min-width:1000px){.a{color:blue}}')
    expect(result.manifest).toEqual({
      'entry.A.css': [{ file: file!.replace('_nuxt/', ''), strategy: 'js', media: '(min-width: 1000px)' }],
    })
    expect(result.report).toHaveLength(1)
  })

  it('deduplicates equal layers of different files', () => {
    const base = '@layer base{*{margin:0}}'
    const result = processCssAssets({
      '_nuxt/a.A.css': `${base}.a{color:red}`,
      '_nuxt/b.B.css': `${base}.b{color:red}`,
    }, options)

    expect(Object.keys(result.emitted)).toHaveLength(1)
    expect(result.manifest['a.A.css']![0]!.file).toBe(result.manifest['b.B.css']![0]!.file)
  })

  it('works with an empty assets dir', () => {
    const result = processCssAssets({ 'style.css': '@media print{.a{color:red}}' }, { ...options, assetsDir: '' })
    expect(Object.keys(result.manifest)).toEqual(['style.css'])
    expect(result.manifest['style.css']![0]!.file).toMatch(/^style\.print\.\w{8}\.css$/)
  })

  it('lists the chunks of a part bigger than maxSize in order', () => {
    const rules = Array.from({ length: 10 }, (_, i) => `.a${i}{margin:${i}px;padding:${i}px}`).join('')
    const result = processCssAssets({ '_nuxt/a.A.css': `.x{color:red}@media print{${rules}}` }, { ...options, maxSize: 120 })
    const parts = result.manifest['a.A.css']!
    expect(parts.length).toBeGreaterThan(1)
    expect(new Set(parts.map(p => p.file)).size).toBe(parts.length)
    parts.forEach(part => expect(part).toMatchObject({ media: 'print', strategy: 'link' }))
    expect(result.report[0]!.parts.map(p => p.chunk)).toEqual(parts.map((_, i) => [i + 1, parts.length]))
    expect(parts.map(p => result.emitted[`_nuxt/${p.file}`]).join('').match(/\.a\d/g)).toHaveLength(10)
  })
})
