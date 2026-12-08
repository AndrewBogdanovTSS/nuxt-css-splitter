import { readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'pathe'
import { describe, expect, it } from 'vitest'
import { $fetch, createPage, setup, useTestContext } from '@nuxt/test-utils/e2e'

import { getPublicDir } from './utils/context'
import { BOX_COLORS, VIEWPORTS, getBackground } from './utils/browser'

describe('nuxt 3', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('../fixtures/nuxt3', import.meta.url)),
    browser: true,
  })

  it('builds with Nuxt 3', async () => {
    expect(useTestContext().nuxt!._version).toMatch(/^3\.17\./)
    const html = await $fetch<string>('/')
    expect(html).toContain('<script data-css-splitter>')
    expect(html).toContain('data-css-split ')
    const files = await readdir(join(getPublicDir(), '_nuxt'))
    expect(files.filter(f => /\.w-gte-\d+px\.\w{8}\.css$/.test(f)).length).toBeGreaterThanOrEqual(3)
  })

  for (const name of ['small', 'medium', 'large'] as const) {
    it(`applies the right styles on a ${name} screen`, async () => {
      const page = await createPage('/', { viewport: VIEWPORTS[name] })
      await expect.poll(() => getBackground(page, '.box')).toBe(BOX_COLORS[name])
      await page.close()
    })
  }

  it('loads media files of lazily loaded CSS on client-side navigation', async () => {
    const page = await createPage('/', { viewport: VIEWPORTS.medium })
    await page.click('#to-lazy')
    await page.waitForSelector('.lazy')
    expect(await getBackground(page, '.lazy')).toBe('rgb(0, 128, 0)')
    await page.close()
  })
})
