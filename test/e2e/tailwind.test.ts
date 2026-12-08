import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'pathe'
import { describe, expect, it } from 'vitest'
import { createPage, setup } from '@nuxt/test-utils/e2e'

import { getBackground, VIEWPORTS } from './utils/browser'
import { getPublicDir } from './utils/context'

describe('tailwind v4: layers + media', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('../fixtures/tailwind', import.meta.url)),
    browser: true,
  })

  it('splits tailwind layers and responsive utilities', async () => {
    const dir = join(getPublicDir(), '_nuxt')
    const files = await readdir(dir)
    expect(files.some(f => /^layer\.theme\.\w{8}\.css$/.test(f))).toBe(true)
    expect(files.some(f => /^layer\.base\.\w{8}\.css$/.test(f))).toBe(true)
    expect(files.some(f => /^layer\.utilities\.\w{8}\.css$/.test(f))).toBe(true)
    expect(files.some(f => /^layer\.utilities\.w-gte-48rem\.\w{8}\.css$/.test(f))).toBe(true)

    const entry = files.find(f => /^entry\.[\w-]+\.css$/.test(f))!
    const css = await readFile(join(dir, entry), 'utf8')
    expect(css).toMatch(/^@layer (properties, ?)?theme, ?base, ?components, ?utilities;/)
    expect(css).not.toMatch(/@layer (theme|base)\s*\{/)
  })

  it('leaves the CSS of async chunks as it is by default', async () => {
    const dir = join(getPublicDir(), '_nuxt')
    const files = await readdir(dir)
    const panel = files.filter(f => f.startsWith('AsyncPanel.'))
    expect(panel).toHaveLength(1)
    const css = await readFile(join(dir, panel[0]!), 'utf8')
    expect(css).toMatch(/@media/)

    const page = await createPage('/', { viewport: VIEWPORTS.medium })
    await expect.poll(() => getBackground(page, '.async-panel')).toBe('rgb(0, 128, 0)')
    await page.close()
  })

  const expected = {
    small: { bg: 'oklch(0.962 0.059 95.617)', padding: '8px', fontSize: '14px', radius: '0px' },
    medium: { bg: 'oklch(0.546 0.245 262.881)', padding: '32px', fontSize: '18px', radius: '0px' },
    large: { bg: 'oklch(0.577 0.245 27.325)', padding: '32px', fontSize: '18px', radius: '12px' },
  }

  for (const name of ['small', 'medium', 'large'] as const) {
    it(`renders the same styles as without splitting on a ${name} screen`, async () => {
      const page = await createPage('/', { viewport: VIEWPORTS[name] })
      const read = () => page.$eval('#card', (el) => {
        const s = getComputedStyle(el)
        return { bg: s.backgroundColor, padding: s.paddingTop, fontSize: s.fontSize, radius: s.borderTopLeftRadius }
      })
      await expect.poll(read).toEqual(expected[name])
      await page.close()
    })
  }
})
