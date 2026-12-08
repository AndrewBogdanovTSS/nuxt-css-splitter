import { describe, expect, it } from 'vitest'

import { combineMedia, findManifestKey, transformHead } from '../../src/runtime/server/inject'
import type { ServerManifest } from '../../src/runtime/server/inject'

const manifest: ServerManifest = {
  'entry.A.css': [
    { file: 'layer.base.X.css', strategy: 'blocking' },
    { file: 'entry.print.Y.css', strategy: 'link', media: 'print' },
    { file: 'entry.w-gte-1000px.Z.css', strategy: 'js', media: '(width>=1000px)' },
  ],
  'page.B.css': [
    { file: 'layer.base.X.css', strategy: 'blocking' },
  ],
}

describe('findManifestKey', () => {
  it('matches by the file name relative to the assets dir', () => {
    expect(findManifestKey('/_nuxt/entry.A.css', manifest)).toBe('entry.A.css')
    expect(findManifestKey('https://cdn.test/app/_nuxt/entry.A.css?v=1#x', manifest)).toBe('entry.A.css')
    expect(findManifestKey('/_nuxt/xentry.A.css', manifest)).toBeUndefined()
  })
})

describe('combineMedia', () => {
  it('combines two media query lists, the media type first', () => {
    expect(combineMedia('', '(min-width: 1px)')).toBe('(min-width: 1px)')
    expect(combineMedia('print', undefined)).toBe('print')
    expect(combineMedia('(min-width: 1px)', 'print')).toBe('print and (min-width: 1px)')
    expect(combineMedia('screen, (orientation: portrait)', '(min-width: 1px), (max-width: 2px)')).toBe(
      'screen and (min-width: 1px), screen and (max-width: 2px), (orientation: portrait) and (min-width: 1px), (orientation: portrait) and (max-width: 2px)',
    )
  })
})

describe('transformHead', () => {
  it('inserts the loader before the first stylesheet and server parts after their source', () => {
    const head = ['<meta charset="utf-8"><link rel="stylesheet" href="/_nuxt/entry.A.css" crossorigin><link rel="modulepreload" href="/_nuxt/a.js">']
    const [out] = transformHead(head, { manifest, loaderCode: 'L()' })
    expect(out).toBe(
      '<meta charset="utf-8">'
      + '<script data-css-splitter>L()</script>'
      + '<link data-css-split rel="stylesheet" href="/_nuxt/entry.A.css" crossorigin>'
      + '<link rel="stylesheet" href="/_nuxt/layer.base.X.css" crossorigin data-css-splitter>'
      + '<link rel="stylesheet" href="/_nuxt/entry.print.Y.css" media="print" crossorigin data-css-splitter>'
      + '<link rel="modulepreload" href="/_nuxt/a.js">',
    )
  })

  it('keeps the base URL / CDN of the source link', () => {
    const [out] = transformHead(['<link href="https://cdn.test/sub/_nuxt/page.B.css" rel="stylesheet">'], { manifest })
    expect(out).toContain('<link rel="stylesheet" href="https://cdn.test/sub/_nuxt/layer.base.X.css" data-css-splitter>')
  })

  it('renders a shared part after every source, where it is in the cascade', () => {
    const [out] = transformHead(['<link rel="stylesheet" href="/_nuxt/entry.A.css"><link rel="stylesheet" href="/_nuxt/page.B.css">'], { manifest })
    expect(out!.match(/layer\.base\.X\.css/g)).toHaveLength(2)
    expect(out!.endsWith('href="/_nuxt/page.B.css"><link rel="stylesheet" href="/_nuxt/layer.base.X.css" data-css-splitter>')).toBe(true)
  })

  it('gives the parts the media, rel and title of their source', () => {
    const [out] = transformHead(['<link rel="alternate stylesheet" title="Dark" media="screen" href="/_nuxt/entry.A.css">'], { manifest })
    expect(out).toContain('<link rel="alternate stylesheet" href="/_nuxt/layer.base.X.css" media="screen" title="Dark" data-css-splitter>')
    expect(out).toContain('<link rel="alternate stylesheet" href="/_nuxt/entry.print.Y.css" media="screen and print" title="Dark" data-css-splitter>')
  })

  it('appends the loader when there is no stylesheet and copies the CSP nonce', () => {
    const out = transformHead(['<script nonce="abc">x</script>'], { manifest, loaderCode: 'L()' })
    expect(out).toEqual(['<script nonce="abc">x</script>', '<script data-css-splitter nonce="abc">L()</script>'])
  })

  it('leaves unrelated links alone', () => {
    const head = ['<link rel="preload" as="style" href="/_nuxt/entry.A.css"><link rel="stylesheet" href="/other.css">']
    expect(transformHead(head, { manifest })).toEqual(head)
  })
})
