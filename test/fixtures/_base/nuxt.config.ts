// Shared by every e2e fixture: the tests read the built CSS and computed styles,
// never sourcemaps or minified server code, so skip that work to build faster.
export default defineNuxtConfig({
  sourcemap: false,
  nitro: {
    minify: false,
  },
  vite: {
    build: {
      reportCompressedSize: false,
    },
  },
  telemetry: false,
})
