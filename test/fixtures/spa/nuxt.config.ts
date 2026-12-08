import CssSplitter from '../../../src/module'

export default defineNuxtConfig({
  extends: ['../_base'],
  modules: [CssSplitter],
  ssr: false,
  app: {
    baseURL: '/sub/',
  },
  compatibilityDate: '2026-12-01',
  cssSplitter: {
    // The CSS of the pages is tested.
    asyncChunks: true,
    minSize: 0,
    report: false,
    media: { strategy: 'link' },
  },
})
