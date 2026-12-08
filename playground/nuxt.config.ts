export default defineNuxtConfig({
  modules: ['@unocss/nuxt', 'nuxt-css-splitter'],
  devtools: { enabled: false },
  app: {
    // Set by the GitHub Pages workflow, which serves the playground under /<repo>/.
    baseURL: process.env.PLAYGROUND_BASE_URL || '/',
  },
  routeRules: {
    '/lazy': { prerender: true },
  },
  compatibilityDate: '2026-12-01',
  // The defaults of 0.2: media queries of the app CSS are split, parts under 1 kB stay in place,
  // the CSS of pages and lazy components (async chunks) is left as it is.
  cssSplitter: {
    layers: {
      // UnoCSS layers that rarely change: one cached file, loaded right away.
      split: { stable: ['properties', 'theme', 'base'] },
    },
  },
})
