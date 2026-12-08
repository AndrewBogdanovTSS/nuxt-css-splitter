import { defineNuxtPlugin, useRouter } from '#app'

/** Set by the inline loader (`src/client/loader.ts`). */
interface CssSplitterRuntime {
  ready: () => Promise<void>
}

/**
 * Holds client-side navigation until the parts the loader inserted for the new page (and
 * whose media matches) are loaded, the same way Vite holds it for the page's own CSS.
 * Hydration of a server-rendered page is not held: its CSS is already in the HTML.
 */
export default defineNuxtPlugin({
  name: 'nuxt-css-splitter',
  setup(nuxtApp) {
    useRouter().beforeResolve(() => {
      if (nuxtApp.isHydrating)
        return
      return (window as unknown as { __cssSplitter?: CssSplitterRuntime }).__cssSplitter?.ready()
    })
  },
})
