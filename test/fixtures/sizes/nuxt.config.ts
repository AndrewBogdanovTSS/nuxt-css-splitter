import CssSplitter from '../../../src/module'

export default defineNuxtConfig({
  modules: [CssSplitter],
  css: ['~/assets/main.css'],
  compatibilityDate: '2026-12-01',
  cssSplitter: {
    report: false,
    minSize: 150,
    maxSize: 700,
    media: { mergeSmall: true },
    layers: { split: ['base'], maxSize: 500 },
  },
})
