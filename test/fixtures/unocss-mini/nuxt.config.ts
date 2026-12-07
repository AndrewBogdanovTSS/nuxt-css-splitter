import CssSplitter from '../../../src/module'

export default defineNuxtConfig({
  extends: ['../_base'],
  modules: ['@unocss/nuxt', CssSplitter],
  compatibilityDate: '2026-12-01',
  cssSplitter: {
    minSize: 0,
    report: false,
    cascadeCheck: 'error',
    layers: {
      // shortcuts and utilities together, preflights on their own
      split: { 'uno-base': ['uno-preflights'], 'uno': ['uno-shortcuts', 'uno-default'] },
    },
  },
})
