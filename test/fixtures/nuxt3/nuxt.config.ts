import CssSplitter from '../../../src/module'

// Nuxt 3 has its own dependencies (a workspace package): the module must keep working with it.
export default defineNuxtConfig({
  extends: ['../_base'],
  modules: [CssSplitter],
  css: ['~/assets/main.css'],
  compatibilityDate: '2025-07-01',
  cssSplitter: {
    minSize: 0,
    report: false,
  },
})
