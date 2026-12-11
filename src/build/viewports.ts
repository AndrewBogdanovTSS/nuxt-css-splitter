import { gzipSync } from 'node:zlib'

import type { ProcessResult } from '../core/process'
import { DEFAULT_HEIGHT, evaluateMedia } from '../devtools/media'
import type { MediaEnv } from '../devtools/media'

/**
 * When the CSS of a part is applied on first load:
 * - `blocking`: before the first paint (source files, `blocking` parts, matching `link` parts,
 *   matching `js` parts with `renderBlocking`);
 * - `after-paint`: inserted by the loader, possibly after the first paint (a layout shift risk);
 * - `low-priority`: downloaded but not applied (`link` parts that do not match);
 * - `off`: not downloaded.
 */
export type LoadPhase = 'blocking' | 'after-paint' | 'low-priority' | 'off'

export interface PhasePart {
  strategy: string
  media?: string
  renderBlocking?: boolean
}

/** `matches`: whether the media of the part matches (`undefined`: unknown, counted as not matching). */
export function getLoadPhase(part: PhasePart, matches: boolean | undefined): LoadPhase {
  switch (part.strategy) {
    case 'blocking':
      return 'blocking'
    case 'link':
      return matches ? 'blocking' : 'low-priority'
    case 'js':
      return matches ? (part.renderBlocking ? 'blocking' : 'after-paint') : 'off'
    default:
      return 'after-paint'
  }
}

export interface Viewport extends Pick<MediaEnv, 'width' | 'pointer'> {
  name: string
}

export const VIEWPORTS: Viewport[] = [
  { name: 'phone', width: 375, pointer: 'coarse' },
  { name: 'tablet', width: 768, pointer: 'coarse' },
  { name: 'laptop', width: 1280, pointer: 'fine' },
  { name: 'desktop', width: 1920, pointer: 'fine' },
]

export type PhaseTotals = Record<LoadPhase, number>

/**
 * gzip bytes of the CSS loaded with the app (not async chunks) per phase, at a viewport.
 * `css`: every source file before the split; `initial`: the files loaded with the app.
 */
export function getViewportTotals(result: ProcessResult, css: Record<string, string>, initial: string[], viewport: Viewport, size: (css: string) => number = gzipSize): PhaseTotals {
  const env: MediaEnv = { type: 'screen', colorScheme: 'light', height: DEFAULT_HEIGHT, width: viewport.width, pointer: viewport.pointer }
  const totals: PhaseTotals = { 'blocking': 0, 'after-paint': 0, 'low-priority': 0, 'off': 0 }
  const byFile = new Map(result.report.map(file => [file.file, file]))
  for (const file of initial) {
    totals.blocking += size(result.updated[file] ?? css[file] ?? '')
    for (const part of byFile.get(file)?.parts ?? []) {
      const matches = part.media ? evaluateMedia(part.media, env) : true
      totals[getLoadPhase(part, matches)] += size(result.emitted[part.file] ?? '')
    }
  }
  return totals
}

function gzipSize(css: string): number {
  return gzipSync(css, { level: 9 }).length
}

/** `size` with a cache, for several viewports of the same build. */
export function memoSize(size: (css: string) => number = gzipSize): (css: string) => number {
  const cache = new Map<string, number>()
  return (css) => {
    let value = cache.get(css)
    if (value === undefined) {
      value = size(css)
      cache.set(css, value)
    }
    return value
  }
}
