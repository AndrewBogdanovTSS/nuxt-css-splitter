import CssSplitter from '../../../src/module'

export default defineNuxtConfig({
  modules: [CssSplitter],
  ssr: false,
  app: {
    baseURL: '/sub/',
  },
  compatibilityDate: '2026-12-01',
  cssSplitter: {
    minSize: 0,
    report: false,
    media: { strategy: 'link' },
  },
})
