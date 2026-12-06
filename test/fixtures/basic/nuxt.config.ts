import CssSplitter from '../../../src/module'

export default defineNuxtConfig({
  modules: [CssSplitter],
  css: ['~/assets/main.css'],
  routeRules: {
    '/prerendered': { prerender: true },
  },
  compatibilityDate: '2026-12-01',
  cssSplitter: {
    minSize: 0,
    report: false,
  },
})
