export default defineNuxtConfig({
  // `./build/css-stats` comes after nuxt-css-splitter: it lists the CSS files once they are split.
  modules: ['@unocss/nuxt', 'nuxt-css-splitter', './build/css-stats'],
  // In `nuxt dev`, the CSS Splitter tab of DevTools previews the split.
  devtools: { enabled: true },
  app: {
    // Set by the GitHub Pages workflow, which serves the playground under /<repo>/.
    baseURL: process.env.PLAYGROUND_BASE_URL || '/',
  },
  css: ['~/assets/theme.css'],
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
