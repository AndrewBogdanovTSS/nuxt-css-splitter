import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'pathe'
import { describe, expect, it } from 'vitest'
import { $fetch, createPage, setup } from '@nuxt/test-utils/e2e'

import { VIEWPORTS, getBackground } from './utils/browser'
import { getPublicDir } from './utils/context'

describe('layers: cascade layers', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('../fixtures/layers', import.meta.url)),
    browser: true,
  })

  it('writes one file per layer group and keeps the layer order in the source', async () => {
    const dir = join(getPublicDir(), '_nuxt')
    const files = await readdir(dir)
    const stable = files.find(f => /^layer\.stable\.\w{8}\.css$/.test(f))
    const utilities = files.find(f => /^layer\.utilities\.\w{8}\.css$/.test(f))
    const utilitiesMedia = files.find(f => /^layer\.utilities\.w-gte-1000px\.\w{8}\.css$/.test(f))
    expect([stable, utilities, utilitiesMedia]).not.toContain(undefined)

    const entry = files.find(f => /^entry\.[\w-]+\.css$/.test(f))!
    const css = await readFile(join(dir, entry), 'utf8')
    expect(css.startsWith('@layer theme,base,components,utilities;') || css.startsWith('@layer theme, base, components, utilities;')).toBe(true)
    expect(css).not.toContain('--brand')
    expect(css).not.toContain('u-bg')
  })

  it('renders blocking layer files right after the source stylesheet', async () => {
    const html = await $fetch<string>('/')
    expect(html).toMatch(/<link data-css-split rel="stylesheet" href="\/_nuxt\/entry\.[\w-]+\.css"[^>]*><link rel="stylesheet" href="\/_nuxt\/layer\.stable\.\w{8}\.css"[^>]*data-css-splitter><link rel="stylesheet" href="\/_nuxt\/layer\.utilities\.\w{8}\.css"/)
    // layer × media goes through the loader
    expect(html).not.toMatch(/<link[^>]+layer\.utilities\.w-gte-1000px/)
  })

  it('keeps the cascade: utilities win over base although base is in a later file', async () => {
    const small = await createPage('/', { viewport: VIEWPORTS.small })
    // `!important` in a lower layer wins, as in the source.
    await expect.poll(() => getBackground(small, '.card')).toBe('rgb(255, 0, 0)')
    await expect.poll(() => small.$eval('.plain', el => getComputedStyle(el).color)).toBe('rgb(0, 128, 0)')
    await expect.poll(() => small.$eval('.card', el => getComputedStyle(el).paddingTop)).toBe('8px')
    await small.close()

    const medium = await createPage('/', { viewport: VIEWPORTS.medium })
    await expect.poll(() => medium.$eval('.card', el => getComputedStyle(el).paddingTop)).toBe('16px')
    await expect.poll(() => medium.$eval('.card', el => getComputedStyle(el).borderRadius)).toBe('8px')
    await medium.close()
  })
})
