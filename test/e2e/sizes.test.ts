import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'pathe'
import { describe, expect, it } from 'vitest'
import { $fetch, createPage, setup } from '@nuxt/test-utils/e2e'

import { VIEWPORTS } from './utils/browser'
import { getPublicDir } from './utils/context'

const color = (page: Awaited<ReturnType<typeof createPage>>, selector: string) =>
  page.$eval(selector, el => getComputedStyle(el).color)

const getLinks = (page: Awaited<ReturnType<typeof createPage>>) =>
  page.$$eval('link[rel=stylesheet]', links => links.map(l => ({ href: l.getAttribute('href') ?? '', media: l.getAttribute('media') ?? '', split: l.hasAttribute('data-css-splitter') })))

describe('sizes: minSize, maxSize, media.mergeSmall', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('../fixtures/sizes', import.meta.url)),
    browser: true,
  })

  it('merges small media parts, keeps small parts of another strategy, chunks big parts', async () => {
    const dir = join(getPublicDir(), '_nuxt')
    const files = await readdir(dir)

    expect(files.filter(f => /^entry\.w-gte-640px-w-gte-768px\.\w{8}\.css$/.test(f))).toHaveLength(1)
    expect(files.filter(f => f.includes('.print.'))).toHaveLength(0)

    const chunks = files.filter(f => /^entry\.w-gte-1000px\.\w{8}\.css$/.test(f))
    expect(chunks.length).toBeGreaterThan(1)
    for (const chunk of chunks) {
      const css = await readFile(join(dir, chunk), 'utf8')
      expect(Buffer.byteLength(css)).toBeLessThanOrEqual(700)
      expect(css).toMatch(/^@media \((?:min-width:\s?|width>=)1000px\)\s?\{/)
    }

    const layerChunks = files.filter(f => /^layer\.base\.\w{8}\.css$/.test(f))
    expect(layerChunks.length).toBeGreaterThan(1)
    for (const chunk of layerChunks)
      expect(Buffer.byteLength(await readFile(join(dir, chunk), 'utf8'))).toBeLessThanOrEqual(500)

    const entry = files.find(f => /^entry\.[\w-]+\.css$/.test(f) && !/\.w-gte-/.test(f))!
    const css = await readFile(join(dir, entry), 'utf8')
    expect(css).toContain('@media print')
    expect(css).not.toContain('.sm')
    expect(css).not.toContain('.c1')
    expect(css).not.toContain('.layered')
  })

  it('renders the layer chunks in order, right after the source', async () => {
    const html = await $fetch<string>('/')
    expect(html).toMatch(/<link data-css-split rel="stylesheet" href="\/_nuxt\/entry\.[\w-]+\.css"[^>]*>(?:<link rel="stylesheet" href="\/_nuxt\/layer\.base\.\w{8}\.css"[^>]*data-css-splitter>){2,}/)
  })

  it('loads nothing on small screens', async () => {
    const page = await createPage('/', { viewport: VIEWPORTS.small })
    await expect.poll(() => color(page, '.layered')).toBe('rgb(0, 0, 255)')
    expect(await color(page, '.sm')).toBe('rgb(0, 0, 0)')
    expect(await color(page, '.first')).toBe('rgb(0, 0, 0)')
    const media = (await getLinks(page)).filter(l => l.split && l.media)
    expect(media.filter(l => l.media !== 'print')).toEqual([])
    await page.close()
  })

  it('loads the merged part on any of its queries and the chunks in order', async () => {
    const tablet = await createPage('/', { viewport: { width: 700, height: 800 } })
    await expect.poll(() => color(tablet, '.sm')).toBe('rgb(0, 0, 255)')
    // The `.md` rule keeps its own `@media (min-width: 768px)` wrapper.
    expect(await color(tablet, '.md')).toBe('rgb(0, 0, 0)')
    await tablet.close()

    const page = await createPage('/', { viewport: VIEWPORTS.medium })
    await expect.poll(() => color(page, '.first')).toBe('rgb(0, 128, 0)')
    expect(await color(page, '.sm')).toBe('rgb(0, 0, 255)')
    expect(await color(page, '.md')).toBe('rgb(0, 128, 0)')
    expect(await color(page, '.layered')).toBe('rgb(0, 0, 255)')
    expect(await color(page, '.last')).toBe('rgb(10, 20, 30)')

    const links = await getLinks(page)
    const source = links.findIndex(l => /\/entry\.[\w-]+\.css$/.test(l.href) && !l.split)
    const chunks = links.filter(l => /\/entry\.w-gte-1000px\./.test(l.href))
    expect(chunks.length).toBeGreaterThan(1)
    // Source, layer chunks, merged part, then the media chunks, consecutive.
    const order = links.slice(source + 1).map(l => l.href.replace(/^.*\/_nuxt\//, '').replace(/\.\w{8}\.css$/, ''))
    expect(order).toEqual([
      ...order.filter(f => f === 'layer.base'),
      'entry.w-gte-640px-w-gte-768px',
      ...chunks.map(() => 'entry.w-gte-1000px'),
    ])
    await page.close()
  })
})
