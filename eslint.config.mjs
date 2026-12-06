// @ts-check
import { createConfigForNuxt } from '@nuxt/eslint-config/flat'

export default createConfigForNuxt({
  features: {
    tooling: true,
    stylistic: true,
  },
  dirs: {
    src: [
      './playground',
      './test/fixtures/basic',
      './test/fixtures/layers',
      './test/fixtures/spa',
      './test/fixtures/tailwind',
      './test/fixtures/unocss',
    ],
  },
})
  .append(
    {
      ignores: ['src/client/loader.generated.ts'],
    },
  )
