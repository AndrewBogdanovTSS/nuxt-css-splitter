import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'pathe'
import { describe, expect, it } from 'vitest'
import { $fetch, createPage, setup } from '@nuxt/test-utils/e2e'

import { VIEWPORTS } from './utils/browser'
import { getPublicDir } from './utils/context'

describe('unocss: preset-wind3 (no cascade layers)', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('../fixtures/unocss-wind3', import.meta.url)),
    browser: true,
  })

  it('splits responsive and print utilities of the UnoCSS entry', async () => {
    const dir = join(getPublicDir(), '_nuxt')
    const files = await readdir(dir)
    for (const pattern of [
      /^entry\.w-gte-640px\.\w{8}\.css$/,
      /^entry\.w-gte-768px\.\w{8}\.css$/,
      /^entry\.w-gte-1536px\.\w{8}\.css$/,
      /^entry\.print\.\w{8}\.css$/,
    ])
      expect(files.some(f => pattern.test(f)), String(pattern)).toBe(true)

    const entry = files.find(f => /^entry\.[\w-]+\.css$/.test(f))!
    const css = await readFile(join(dir, entry), 'utf8')
    expect(css).not.toContain('@media')
    expect(css).not.toContain('--unocss')
  })

  it('orders parts so that `md:` is loaded after `sm:`', async () => {
    // UnoCSS outputs the `card` shortcut (with `md:p-8`) before the `sm:` utilities.
    const html = await $fetch<string>('/')
    const manifest = /\((\{"entry[^<]+\})\)<\/script>/.exec(html)?.[1]
    expect(manifest).toBeDefined()
    const parts = JSON.parse(manifest!) as Record<string, Array<[string, string, string?]>>
    const entry = Object.entries(parts).find(([key]) => key.startsWith('entry.'))![1]
    expect(entry.map(([, , media]) => media)).toEqual(['print', '(width>=640px)', '(width>=768px)', '(width>=1536px)'])
  })

  const read = (page: Awaited<ReturnType<typeof createPage>>) => page.$eval('#card', (el) => {
    const s = getComputedStyle(el)
    return { bg: s.backgroundColor, padding: s.paddingTop, fontSize: s.fontSize, radius: s.borderTopLeftRadius }
  })

  // Measured on the same fixture built with `cssSplitter: { enabled: false }` (Chromium).
  // On medium / large screens `md:` / `2xl:` also win in print: UnoCSS emits `print:` before them.
  // With the parts loaded by first appearance, `sm:text-base` (16px) would win over `md:text-lg`.
  const amber = { bg: 'rgb(254, 243, 199)', padding: '8px', fontSize: '14px', radius: '4px' }
  const blue = { bg: 'rgb(37, 99, 235)', padding: '32px', fontSize: '18px', radius: '4px' }
  const red = { bg: 'rgb(220, 38, 38)', padding: '32px', fontSize: '18px', radius: '12px' }
  const reference = {
    small: { screen: amber, print: { ...amber, bg: 'rgb(255, 255, 255)' } },
    medium: { screen: blue, print: blue },
    large: { screen: red, print: red },
  }

  for (const name of ['small', 'medium', 'large'] as const) {
    for (const media of ['screen', 'print'] as const) {
      it(`applies the same styles as without splitting: ${name} screen, ${media}`, async () => {
        const page = await createPage('/', { viewport: VIEWPORTS[name] })
        await page.emulateMedia({ media })
        await expect.poll(() => read(page)).toEqual(reference[name][media])
        await page.close()
      })
    }
  }
})
