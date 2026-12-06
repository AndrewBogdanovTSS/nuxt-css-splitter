import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'pathe'
import { describe, expect, it } from 'vitest'
import { $fetch, createPage, setup } from '@nuxt/test-utils/e2e'

import { VIEWPORTS } from './utils/browser'
import { getPublicDir } from './utils/context'

describe('unocss: preset-mini in cascade layers, grouped', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('../fixtures/unocss-mini', import.meta.url)),
    browser: true,
  })

  it('groups UnoCSS layers into files', async () => {
    const dir = join(getPublicDir(), '_nuxt')
    const files = await readdir(dir)
    for (const pattern of [
      /^layer\.uno-base\.\w{8}\.css$/,
      /^layer\.uno\.\w{8}\.css$/,
      /^layer\.uno\.w-gte-640px\.\w{8}\.css$/,
      /^layer\.uno\.w-gte-768px\.\w{8}\.css$/,
      /^layer\.uno\.w-gte-1536px\.\w{8}\.css$/,
      /^layer\.uno\.print\.\w{8}\.css$/,
    ])
      expect(files.some(f => pattern.test(f)), String(pattern)).toBe(true)

    const uno = await readFile(join(dir, files.find(f => /^layer\.uno\.\w{8}\.css$/.test(f))!), 'utf8')
    expect(uno).toMatch(/^@layer uno-shortcuts\{[\s\S]*\}@layer uno-default\{/)

    const entry = files.find(f => /^entry\.[\w-]+\.css$/.test(f))!
    expect(await readFile(join(dir, entry), 'utf8')).toMatch(/^@layer uno-preflights, ?uno-shortcuts, ?uno-default;\s*$/)
  })

  it('renders the layer groups after the source, in order', async () => {
    const html = await $fetch<string>('/')
    expect(html).toMatch(/<link data-css-split rel="stylesheet" href="\/_nuxt\/entry\.[\w-]+\.css"[^>]*><link rel="stylesheet" href="\/_nuxt\/layer\.uno-base\.\w{8}\.css"[^>]*><link rel="stylesheet" href="\/_nuxt\/layer\.uno\.\w{8}\.css"[^>]*><link rel="stylesheet" href="\/_nuxt\/layer\.uno\.print\.\w{8}\.css" media="print"/)
  })

  const read = (page: Awaited<ReturnType<typeof createPage>>) => page.$eval('#card', (el) => {
    const s = getComputedStyle(el)
    return { bg: s.backgroundColor, padding: s.paddingTop, fontSize: s.fontSize, radius: s.borderTopLeftRadius }
  })

  // Measured on the same fixture built with `cssSplitter: { enabled: false }` (Chromium).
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
