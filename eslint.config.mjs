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
      './test/fixtures/devtools',
      './test/fixtures/layers',
      './test/fixtures/sizes',
      './test/fixtures/spa',
      './test/fixtures/tailwind',
      './test/fixtures/unocss-mini',
      './test/fixtures/unocss-wind3',
      './test/fixtures/unocss-wind4',
    ],
  },
})
  .append(
    {
      ignores: ['src/client/loader.generated.ts'],
    },
  )
