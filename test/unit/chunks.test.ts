import { describe, expect, it } from 'vitest'

import { getAsyncCss } from '../../src/build/chunks'
import type { BundleAssetInfo, BundleChunkInfo } from '../../src/build/chunks'

function chunk(isEntry: boolean, imports: string[], css: string[]): BundleChunkInfo {
  return { type: 'chunk', isEntry, imports, viteMetadata: { importedCss: new Set(css) } }
}

const asset: BundleAssetInfo = { type: 'asset' }

describe('getAsyncCss', () => {
  it('returns the CSS of chunks no entry imports statically', () => {
    const bundle = {
      'entry.js': chunk(true, ['vendor.js'], ['entry.css']),
      'vendor.js': chunk(false, [], ['vendor.css']),
      'index.js': chunk(false, ['vendor.js', 'shared.js'], ['index.css']),
      'shared.js': chunk(false, [], ['shared.css']),
      'entry.css': asset,
      'vendor.css': asset,
      'index.css': asset,
      'shared.css': asset,
      'orphan.css': asset,
    }
    expect([...getAsyncCss(bundle)].sort()).toEqual(['index.css', 'shared.css'])
  })

  it('keeps CSS imported by both an entry and an async chunk out', () => {
    const bundle = {
      'entry.js': chunk(true, [], ['common.css']),
      'page.js': chunk(false, [], ['common.css', 'page.css']),
    }
    expect([...getAsyncCss(bundle)]).toEqual(['page.css'])
  })

  it('handles import cycles and chunks without metadata', () => {
    const bundle = {
      'entry.js': chunk(true, ['a.js'], []),
      'a.js': chunk(false, ['entry.js'], ['a.css']),
      'b.js': { type: 'chunk' as const, isEntry: false, imports: [] },
    }
    expect([...getAsyncCss(bundle)]).toEqual([])
  })
})
