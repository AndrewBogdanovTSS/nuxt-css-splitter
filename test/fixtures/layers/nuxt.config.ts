import CssSplitter from '../../../src/module'

export default defineNuxtConfig({
  modules: [CssSplitter],
  css: ['~/assets/main.css'],
  compatibilityDate: '2026-12-01',
  cssSplitter: {
    minSize: 0,
    report: false,
    layers: {
      split: { stable: ['theme', 'base'], utilities: ['utilities'] },
    },
  },
})
