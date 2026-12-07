export default defineNuxtConfig({
  modules: ['nuxt-css-splitter'],
  devtools: { enabled: false },
  app: {
    // Set by the GitHub Pages workflow, which serves the playground under /<repo>/.
    baseURL: process.env.PLAYGROUND_BASE_URL || '/',
  },
  css: ['~/assets/main.css'],
  routeRules: {
    '/lazy': { prerender: true },
  },
  compatibilityDate: '2026-12-01',
  cssSplitter: {
    minSize: 0,
    layers: {
      split: {
        stable: ['reset', 'base'],
        ui: ['components', 'utilities'],
        animations: ['animations'],
      },
      strategies: {
        animations: 'idle',
      },
    },
  },
})
