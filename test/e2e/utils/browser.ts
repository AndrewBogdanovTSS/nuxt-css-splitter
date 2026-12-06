import type { Page } from 'playwright-core'

export const VIEWPORTS = {
  small: { width: 500, height: 800 },
  medium: { width: 1500, height: 800 },
  large: { width: 2500, height: 800 },
} as const

export const BOX_COLORS = {
  small: 'rgb(245, 222, 179)',
  medium: 'rgb(139, 0, 139)',
  large: 'rgb(0, 0, 255)',
} as const

export function getBackground(page: Page, selector: string): Promise<string> {
  return page.$eval(selector, el => getComputedStyle(el).backgroundColor)
}

/** `href`s of stylesheets inserted by the module (server or loader). */
export function getSplitLinks(page: Page): Promise<string[]> {
  return page.$$eval('link[data-css-splitter]', links => links.map(l => l.getAttribute('href') ?? ''))
}
