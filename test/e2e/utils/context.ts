import { join } from 'pathe'
import { useTestContext } from '@nuxt/test-utils/e2e'

/** Public output directory of the fixture built by `setup()`. */
export function getPublicDir(): string {
  return join(useTestContext().nuxt!.options.nitro.output!.dir!, 'public')
}
