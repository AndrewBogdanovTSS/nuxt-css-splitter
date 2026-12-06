import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'pathe'
import { describe, expect, it } from 'vitest'
import { $fetch, createPage, setup } from '@nuxt/test-utils/e2e'

import { VIEWPORTS } from './utils/browser'
import { getPublicDir } from './utils/context'

describe('unocss: preset-wind4 with outputToCssLayers', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('../fixtures/unocss-wind4', import.meta.url)),
    browser: true,
  })

  it('splits UnoCSS layers, shortcuts and responsive utilities', async () => {
    const dir = join(getPublicDir(), '_nuxt')
    const files = await readdir(dir)
    for (const pattern of [
      /^layer\.properties\.\w{8}\.css$/,
      /^layer\.theme\.\w{8}\.css$/,
      /^layer\.base\.\w{8}\.css$/,
      /^layer\.shortcuts\.\w{8}\.css$/,
      /^layer\.shortcuts\.w-gte-48rem\.\w{8}\.css$/,
      /^layer\.default\.\w{8}\.css$/,
      /^layer\.default\.w-gte-48rem\.\w{8}\.css$/,
      /^layer\.default\.w-gte-96rem\.\w{8}\.css$/,
      /^layer\.default\.print\.\w{8}\.css$/,
    ])
      expect(files.some(f => pattern.test(f)), String(pattern)).toBe(true)

    // UnoCSS placeholders are resolved before the split
    for (const file of files.filter(f => f.endsWith('.css'))) {
      const css = await readFile(join(dir, file), 'utf8')
      expect(css, file).not.toContain('--unocss')
    }

    const entry = files.find(f => /^entry\.[\w-]+\.css$/.test(f))!
    expect(await readFile(join(dir, entry), 'utf8')).toMatch(/^@layer properties, ?theme, ?base, ?shortcuts, ?default;\s*$/)
  })

  it('renders layer files after the source and print styles with a media attribute', async () => {
    const html = await $fetch<string>('/')
    expect(html).toMatch(/<link data-css-split rel="stylesheet" href="\/_nuxt\/entry\.[\w-]+\.css"[^>]*><link rel="stylesheet" href="\/_nuxt\/layer\.properties\./)
    expect(html).toMatch(/<link rel="stylesheet" href="\/_nuxt\/layer\.default\.print\.\w{8}\.css" media="print"/)
  })

  const read = (page: Awaited<ReturnType<typeof createPage>>) => page.$eval('#card', (el) => {
    const s = getComputedStyle(el)
    return { bg: s.backgroundColor, padding: s.paddingTop, fontSize: s.fontSize, radius: s.borderTopLeftRadius }
  })

  // Measured on the same fixture built with `cssSplitter: { enabled: false }` (Chromium).
  // On medium / large screens `md:` / `2xl:` also win in print: UnoCSS emits `print:` before them.
  const amber = { bg: 'oklab(0.962 -0.00577481 0.0587167)', padding: '8px', fontSize: '14px', radius: '4px' }
  const white = { ...amber, bg: 'oklab(0.999994 0.0000455678 0.0000200868)' }
  const blue = { bg: 'oklab(0.546 -0.030363 -0.243111)', padding: '32px', fontSize: '18px', radius: '4px' }
  const red = { bg: 'oklab(0.577 0.217662 0.112464)', padding: '32px', fontSize: '18px', radius: '12px' }
  const reference = {
    small: { screen: amber, print: white },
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
