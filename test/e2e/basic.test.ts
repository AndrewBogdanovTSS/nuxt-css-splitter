import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'pathe'
import { describe, expect, it } from 'vitest'
import { $fetch, createPage, setup, url } from '@nuxt/test-utils/e2e'

import { getPublicDir } from './utils/context'
import { BOX_COLORS, VIEWPORTS, getBackground, getSplitLinks } from './utils/browser'

const rootDir = fileURLToPath(new URL('../fixtures/basic', import.meta.url))

describe('basic: media queries', async () => {
  await setup({ rootDir, browser: true })

  it('writes split files and removes media queries from sources', async () => {
    const publicDir = getPublicDir()
    const files = await readdir(join(publicDir, '_nuxt'))
    const splitFiles = files.filter(f => /\.w-gte-\d+px\.\w{8}\.css$/.test(f))
    expect(splitFiles.length).toBeGreaterThanOrEqual(3)

    for (const file of files.filter(f => f.endsWith('.css') && !splitFiles.includes(f) && !f.includes('.print.'))) {
      const css = await readFile(join(publicDir, '_nuxt', file), 'utf8')
      expect(css, file).not.toMatch(/@media[^{]*(min-width|width>=)/)
    }
  })

  it('stores the report of the build for Nuxt DevTools, outside of the published output', async () => {
    const report = JSON.parse(await readFile(join(rootDir, 'node_modules/.cache/nuxt-css-splitter/report.json'), 'utf8'))
    expect(report.kind).toBe('build')
    expect(Date.now() - Date.parse(report.date)).toBeLessThan(10 * 60_000)
    const entry = report.files.find((file: { file: string }) => /^_nuxt\/entry\.[\w-]+\.css$/.test(file.file))
    expect(entry.parts.length).toBeGreaterThan(0)
    // Exact sizes of the files written to the output.
    for (const part of entry.parts)
      expect(part.size).toBe((await readFile(join(getPublicDir(), part.file))).length)

    const files = await readdir(getPublicDir(), { recursive: true })
    expect(files.filter(file => file.endsWith('report.json'))).toEqual([])
  })

  it('renders the loader before stylesheets and links of the link strategy (print)', async () => {
    const html = await $fetch<string>('/')
    const loader = html.indexOf('<script data-css-splitter>')
    const firstStylesheet = html.search(/<link[^>]+rel="stylesheet"/)
    expect(loader).toBeGreaterThan(-1)
    expect(loader).toBeLessThan(firstStylesheet)
    expect(html).toMatch(/<link rel="stylesheet" href="\/_nuxt\/[\w-]+\.print\.\w{8}\.css" media="print"[^>]*data-css-splitter>/)
    expect(html).toContain('data-css-split ')
  })

  for (const [name, viewport] of Object.entries(VIEWPORTS) as Array<[keyof typeof VIEWPORTS, typeof VIEWPORTS[keyof typeof VIEWPORTS]]>) {
    it(`applies the right styles on a ${name} screen (SSR)`, async () => {
      const page = await createPage('/', { viewport })
      await expect.poll(() => getBackground(page, '.box')).toBe(BOX_COLORS[name])

      const links = await getSplitLinks(page)
      // `.box` media files of the page CSS: none on small screens, 1000px on medium, both on large.
      const expected = { small: 0, medium: 1, large: 2 }[name]
      expect(links.filter(l => /\/box\.w-gte-\d+px\./.test(l))).toHaveLength(expected)
      // Media files are inserted right after their source stylesheet.
      if (expected > 0) {
        const order = await page.$$eval('link[rel=stylesheet]', ls => ls.map(l => l.getAttribute('href') ?? ''))
        const source = order.findIndex(h => /\/box\.[\w-]+\.css$/.test(h) && !h.includes('w-gte') && !h.includes('print'))
        expect(order[source + 1]).toMatch(/\/box\.w-gte-1000px\./)
      }
      await page.close()
    })

    it(`applies the right styles on a ${name} screen (prerendered)`, async () => {
      const html = await readFile(join(getPublicDir(), 'prerendered/index.html'), 'utf8')
      expect(html).toContain('<script data-css-splitter>')

      const page = await createPage('/prerendered', { viewport })
      await expect.poll(() => getBackground(page, '.box')).toBe(BOX_COLORS[name])
      await page.close()
    })
  }

  it('loads media files of lazily loaded CSS on client-side navigation', async () => {
    const page = await createPage('/', { viewport: VIEWPORTS.medium })
    await page.click('#to-lazy')
    await page.waitForSelector('.lazy')
    await expect.poll(() => getBackground(page, '.lazy')).toBe('rgb(0, 128, 0)')
    await page.close()
  })

  it('holds client-side navigation until the matching media files are loaded', async () => {
    const page = await createPage(undefined, { viewport: VIEWPORTS.medium })
    let release!: () => void
    let requested!: () => void
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const isRequested = new Promise<void>((resolve) => {
      requested = resolve
    })
    await page.route(/\/lazy\.w-gte-1000px\.\w{8}\.css$/, async (route) => {
      requested()
      await held
      await route.continue()
    })
    // Routed before the page loads: `<NuxtLink>` may prefetch the page (and its CSS) right after hydration.
    await page.goto(url('/'), { waitUntil: 'hydration' })
    await page.click('#to-lazy')
    await isRequested
    await page.waitForTimeout(300)
    const shown = await page.$('.lazy')
    release()
    expect(shown).toBeNull()
    await page.waitForSelector('.lazy')
    expect(await getBackground(page, '.lazy')).toBe('rgb(0, 128, 0)')
    await page.close()
  })

  it('does not hold navigation for media files that do not match', async () => {
    const page = await createPage('/', { viewport: VIEWPORTS.small })
    await page.click('#to-lazy')
    await page.waitForSelector('.lazy')
    expect(await getBackground(page, '.lazy')).toBe('rgb(245, 222, 179)')
    expect((await getSplitLinks(page)).filter(l => l.includes('/lazy.'))).toEqual([])
    await page.close()
  })

  it('drops the parts and media listeners of a removed source', async () => {
    const page = await createPage('/', { viewport: VIEWPORTS.small })
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.$eval('link[rel=stylesheet][href*="/box."]:not([data-css-splitter])', link => link.remove())
    await page.setViewportSize(VIEWPORTS.large)
    await page.waitForTimeout(300)
    expect(errors).toEqual([])
    expect((await getSplitLinks(page)).filter(l => l.includes('/box.w-gte-'))).toEqual([])
    await page.close()
  })

  it('gives the parts the media of their source', async () => {
    const page = await createPage('/', { viewport: VIEWPORTS.large })
    await expect.poll(() => getBackground(page, '.box')).toBe(BOX_COLORS.large)
    // The same source, loaded for print only: its parts must not apply on screen.
    const media = await page.evaluate(async () => {
      const source = document.querySelector<HTMLLinkElement>('link[rel=stylesheet][href*="/box."]:not([data-css-splitter])')!
      const copy = document.createElement('link')
      copy.rel = 'stylesheet'
      copy.media = 'print'
      copy.href = source.getAttribute('href')!
      document.head.append(copy)
      await new Promise(resolve => setTimeout(resolve, 100))
      const parts: string[] = []
      for (let next = copy.nextElementSibling; next?.hasAttribute('data-css-splitter'); next = next.nextElementSibling)
        parts.push(next.getAttribute('media') ?? '')
      return parts
    })
    expect(media.length).toBeGreaterThan(0)
    expect(media.every(m => m.startsWith('print'))).toBe(true)
    await page.close()
  })

  it('loads media files when the viewport starts to match', async () => {
    const page = await createPage('/', { viewport: VIEWPORTS.small })
    await expect.poll(() => getBackground(page, '.box')).toBe(BOX_COLORS.small)
    await page.setViewportSize(VIEWPORTS.large)
    await expect.poll(() => getBackground(page, '.box')).toBe(BOX_COLORS.large)
    await page.setViewportSize(VIEWPORTS.small)
    await expect.poll(() => getBackground(page, '.box')).toBe(BOX_COLORS.small)
    await page.close()
  })

  it('applies print styles', async () => {
    const page = await createPage('/', { viewport: VIEWPORTS.medium })
    await page.emulateMedia({ media: 'print' })
    await expect.poll(() => getBackground(page, '.box')).toBe('rgb(255, 255, 255)')
    await page.close()
  })
})
