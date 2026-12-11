import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { $fetch, createPage, setup, url } from '@nuxt/test-utils/e2e'
import type { Page } from 'playwright-core'

import { getBackground } from './utils/browser'

const rootDir = fileURLToPath(new URL('../fixtures/render-blocking', import.meta.url))

/** How long the server takes to answer a delayed part. */
const DELAY = 1500
const WIDTH_PART = /\/entry\.w-gte-1000px\.\w{8}\.css$/
const LANDSCAPE_PART = /\/entry\.orientation-landscape\.\w{8}\.css$/
const LARGE = { width: 1500, height: 800 }
const SMALL = { width: 500, height: 800 }

interface Loaded {
  page: Page
  /** URLs of every request, in order. */
  requests: string[]
  /** CSP violations reported by the page. */
  violations: string[]
}

/** Opens `/` with the parts matching `delayed` answered `DELAY` ms late. */
async function open(viewport: { width: number, height: number }, delayed?: RegExp): Promise<Loaded> {
  const page = await createPage(undefined, { viewport })
  const requests: string[] = []
  const violations: string[] = []
  page.on('request', request => requests.push(request.url()))
  page.on('console', (message) => {
    if (/Content Security Policy/i.test(message.text()))
      violations.push(message.text())
  })
  if (delayed) {
    await page.route(delayed, async (route) => {
      await new Promise(resolve => setTimeout(resolve, DELAY))
      await route.continue()
    })
  }
  await page.goto(url('/'), { waitUntil: 'load' })
  await page.evaluate(() => (window as unknown as { __cssSplitter: { ready: () => Promise<void> } }).__cssSplitter.ready())
  return { page, requests, violations }
}

/**
 * `first-contentful-paint` and the `responseEnd` of the first resource matching `part`.
 * The paint entry can be recorded after `load` (macOS runners): it is awaited, up to 5 s.
 */
function getTimings(page: Page, part: RegExp) {
  return page.evaluate(async (source) => {
    const pattern = new RegExp(source)
    const paint = await new Promise<PerformanceEntry | undefined>((resolve) => {
      const timeout = setTimeout(() => resolve(undefined), 5000)
      new PerformanceObserver((list, observer) => {
        const entry = list.getEntriesByName('first-contentful-paint')[0]
        if (entry) {
          clearTimeout(timeout)
          observer.disconnect()
          resolve(entry)
        }
      }).observe({ type: 'paint', buffered: true })
    })
    const resource = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).find(entry => pattern.test(entry.name))
    return { fcp: paint?.startTime, responseEnd: resource?.responseEnd }
  }, part.source)
}

describe('renderBlocking and preload', async () => {
  await setup({ rootDir, browser: true })

  it('renders a preload hint for flagged js parts only', async () => {
    const html = await $fetch<string>('/')
    // `>` is not escaped in attributes: `media="(width>=1000px)"`.
    const preloads = html.match(/<link rel="preload" as="style".*?data-css-splitter-preload>/g) ?? []
    expect(preloads).toHaveLength(1)
    expect(preloads[0]).toMatch(/ href="\/_nuxt\/entry\.w-gte-1000px\.\w{8}\.css" media="\(width>=1000px\)" /)
  })

  it('holds the first paint until a matching render-blocking part is loaded', async () => {
    const { page } = await open(LARGE, WIDTH_PART)
    expect(await page.$eval('link[data-css-splitter][href*="w-gte-1000px"]', link => link.getAttribute('blocking'))).toBe('render')
    const { fcp, responseEnd } = await getTimings(page, WIDTH_PART)
    expect(responseEnd).toBeGreaterThanOrEqual(DELAY)
    expect(fcp).toBeGreaterThanOrEqual(responseEnd!)
    expect(await getBackground(page, '.box')).toBe('rgb(0, 0, 255)')
    await page.close()
  })

  it('paints before a plain js part is loaded', async () => {
    const { page } = await open(LARGE, LANDSCAPE_PART)
    expect(await page.$eval('link[data-css-splitter][href*="orientation-landscape"]', link => link.hasAttribute('blocking'))).toBe(false)
    const { fcp, responseEnd } = await getTimings(page, LANDSCAPE_PART)
    expect(responseEnd).toBeGreaterThanOrEqual(DELAY)
    expect(fcp).toBeLessThan(responseEnd!)
    await page.close()
  })

  it('requests a matching preloaded part exactly once', async () => {
    const { page, requests } = await open(LARGE)
    expect(requests.filter(request => WIDTH_PART.test(request))).toHaveLength(1)
    await page.close()
  })

  it('never requests a part that does not match', async () => {
    const { page, requests } = await open(SMALL)
    expect(requests.filter(request => WIDTH_PART.test(request))).toEqual([])
    expect(await getBackground(page, '.box')).toBe('rgb(245, 222, 179)')
    await page.close()
  })

  it('does not block parts inserted after the page loaded (resize)', async () => {
    const { page } = await open(SMALL)
    await page.setViewportSize(LARGE)
    await expect.poll(() => getBackground(page, '.box')).toBe('rgb(0, 0, 255)')
    expect(await page.$eval('link[data-css-splitter][href*="w-gte-1000px"]', link => link.hasAttribute('blocking'))).toBe(false)
    await page.close()
  })

  it('works under a CSP without style nonces', async () => {
    const { page, violations } = await open(LARGE)
    expect(await page.$eval('.landscape', el => getComputedStyle(el).color)).toBe('rgb(255, 0, 0)')
    expect(violations).toEqual([])
    await page.close()
  })
})
