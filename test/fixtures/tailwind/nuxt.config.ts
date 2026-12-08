import tailwindcss from '@tailwindcss/vite'
import CssSplitter from '../../../src/module'

export default defineNuxtConfig({
  extends: ['../_base'],
  modules: [CssSplitter],
  css: ['~/assets/main.css'],
  compatibilityDate: '2026-12-01',
  vite: {
    plugins: [tailwindcss()],
  },
  cssSplitter: {
    minSize: 0,
    report: false,
    cascadeCheck: 'error',
    layers: true,
  },
})
