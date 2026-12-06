import CssSplitter from '../../../src/module'

export default defineNuxtConfig({
  modules: ['@unocss/nuxt', CssSplitter],
  compatibilityDate: '2026-12-01',
  cssSplitter: {
    minSize: 0,
    report: false,
    cascadeCheck: 'error',
    layers: true,
  },
})
