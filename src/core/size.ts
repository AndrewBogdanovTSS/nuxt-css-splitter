import { gzipSync } from 'node:zlib'

import type { SizeUnit } from './types'

export function byteLength(css: string): number {
  return Buffer.byteLength(css, 'utf8')
}

/** Size of a CSS file in the given unit. */
export function measureSize(css: string, unit: SizeUnit): number {
  return unit === 'gzip' ? gzipSync(css, { level: 9 }).length : byteLength(css)
}
