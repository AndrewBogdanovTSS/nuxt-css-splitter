import CssSplitter from '../../../src/module'

// Run in dev by the e2e test: the DevTools route previews the split of the dev CSS.
export default defineNuxtConfig({
  extends: ['../_base'],
  modules: ['@unocss/nuxt', CssSplitter],
  app: {
    baseURL: '/base/',
  },
  css: ['~/assets/main.css'],
  compatibilityDate: '2026-12-01',
  cssSplitter: {
    minSize: 100,
    layers: ['components'],
  },
})
