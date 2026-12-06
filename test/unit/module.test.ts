import { describe, expect, it } from 'vitest'
import CssSplitter from '../../src/module'

describe('module', () => {
  it('exposes meta', async () => {
    const meta = await CssSplitter.getMeta?.()
    expect(meta?.name).toBe('nuxt-css-splitter')
    expect(meta?.configKey).toBe('cssSplitter')
  })
})
