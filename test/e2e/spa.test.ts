import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createPage, setup } from '@nuxt/test-utils/e2e'

import { BOX_COLORS, VIEWPORTS, getBackground, getSplitLinks } from './utils/browser'

describe('spa: ssr false, baseURL and the link strategy', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('../fixtures/spa', import.meta.url)),
    browser: true,
  })

  for (const name of ['small', 'medium', 'large'] as const) {
    it(`applies the right styles on a ${name} screen`, async () => {
      const page = await createPage('/sub/', { viewport: VIEWPORTS[name] })
      await page.waitForSelector('.box')
      await expect.poll(() => getBackground(page, '.box')).toBe(BOX_COLORS[name])

      // link strategy: all media files are linked with a media attribute, under the base URL
      const links = await getSplitLinks(page)
      expect(links.filter(l => l.includes('w-gte-'))).toHaveLength(2)
      for (const link of links)
        expect(link).toMatch(/^(https?:\/\/[^/]+)?\/sub\/_nuxt\//)
      await page.close()
    })
  }
})
