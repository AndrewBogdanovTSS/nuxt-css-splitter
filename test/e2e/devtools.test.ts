import { fileURLToPath } from 'node:url'
import { loadNuxt } from '@nuxt/kit'
import { join } from 'pathe'
import { describe, expect, it } from 'vitest'
import { $fetch, fetch, setup } from '@nuxt/test-utils/e2e'

import type { PreviewResponse } from '../../src/devtools/server'

describe('devtools: dev server routes', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('../fixtures/devtools', import.meta.url)),
    dev: true,
  })

  it('serves the page and its icon under app.baseURL', async () => {
    const html = await $fetch<string>('/base/__css-splitter/')
    expect(html).toContain('<title>CSS Splitter</title>')
    expect(await $fetch<string>('/base/__css-splitter/icon.svg', { responseType: 'text' })).toContain('<svg')

    const redirect = await fetch('/base/__css-splitter', { redirect: 'manual' })
    expect(redirect.status).toBe(302)
    expect(redirect.headers.get('location')).toBe('/base/__css-splitter/')
  })

  it('previews the split of the dev CSS: global CSS, UnoCSS and page styles', async () => {
    const { report, error } = await $fetch<PreviewResponse>('/base/__css-splitter/api/preview')
    expect(error).toBeUndefined()
    expect(report!.kind).toBe('preview')
    expect(report!.errors).toEqual([])

    const entry = report!.files.find(file => file.file === '_nuxt/entry.css')!
    expect(entry.inputs).toEqual(expect.arrayContaining(['assets/main.css', '__uno.css']))
    expect(entry.async).toBe(false)
    expect(entry.layers).toEqual(expect.arrayContaining([{ name: 'reset' }, { name: 'components', group: 'components' }]))

    const parts = entry.parts.map(part => [part.layer, part.media, part.strategy])
    expect(parts).toEqual(expect.arrayContaining([
      ['components', undefined, 'blocking'],
      // Minified with Lightning CSS, as in production: `min-width` becomes range syntax.
      ['components', '(width>=768px)', 'js'],
      // UnoCSS breakpoints
      [undefined, expect.stringMatching(/^\(width ?>= ?48rem\)$/), 'js'],
    ]))
    const md = entry.parts.find(part => part.media === '(width>=768px)')!
    expect(md.match!['screen-light']).toEqual([[768, null]])
    expect(md.size).toBeGreaterThan(0)
    expect(md.gzip).toBeGreaterThan(0)
    expect(entry.kept).toEqual([expect.objectContaining({ media: 'print', strategy: 'link', minSize: 100 })])

    // The CSS of the page is an async chunk, not split by default.
    expect(report!.asyncChunks).toBe(false)
    expect(report!.skipped.map(file => file.file)).toContain('_nuxt/index.css')
  })

  it('reports a version that the page polls', async () => {
    const version = await $fetch<{ preview: string, build: number }>('/base/__css-splitter/api/version')
    expect(version.preview).toMatch(/^\w+-\d+$/)
    expect(typeof version.build).toBe('number')
  })
})

describe('devtools: tab', () => {
  const rootDir = fileURLToPath(new URL('../fixtures/devtools', import.meta.url))

  async function getTabs(dev: boolean, cssSplitter: Record<string, unknown> = {}) {
    const nuxt = await loadNuxt({ cwd: rootDir, dev, overrides: { cssSplitter, buildDir: join(rootDir, `.nuxt/tabs-${dev}-${Object.keys(cssSplitter).join()}`) } })
    try {
      const tabs: Array<{ name: string, title: string, icon: string, view: { type: string, src: string } }> = []
      // What Nuxt DevTools does to list custom tabs.
      await (nuxt.callHook as (name: string, tabs: unknown[]) => Promise<void>)('devtools:customTabs', tabs)
      return tabs.filter(tab => tab.name === 'css-splitter')
    }
    finally {
      await nuxt.close()
    }
  }

  it('adds the "CSS Splitter" tab in dev, under app.baseURL', async () => {
    expect(await getTabs(true)).toEqual([{
      name: 'css-splitter',
      title: 'CSS Splitter',
      icon: '/base/__css-splitter/icon.svg',
      view: { type: 'iframe', src: '/base/__css-splitter/' },
    }])
  })

  it('adds no tab with `devtools: false` or in production', async () => {
    expect(await getTabs(true, { devtools: false })).toEqual([])
    expect(await getTabs(false)).toEqual([])
  })
})
