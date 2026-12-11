import CssSplitter from '../../../src/module'

export default defineNuxtConfig({
  extends: ['../_base'],
  modules: [CssSplitter],
  css: ['~/assets/main.css'],
  routeRules: {
    // Strict styles: part and preload links need no nonce, only the inline loader script does.
    '/**': { headers: { 'Content-Security-Policy': 'default-src \'self\'; script-src \'self\' \'unsafe-inline\'; style-src \'self\'' } },
  },
  compatibilityDate: '2026-12-01',
  cssSplitter: {
    report: false,
    minSize: 0,
    media: {
      overrides: [
        { match: 'print', strategy: 'link' },
        { match: 'width', renderBlocking: true, preload: true },
      ],
    },
  },
})
