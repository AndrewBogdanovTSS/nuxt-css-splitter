# Changelog


## v0.3.0

[compare changes](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/compare/v0.2.0...v0.3.0)

### 🚀 Enhancements

- Nuxt DevTools tab **CSS Splitter** (dev only, also at `/__css-splitter/`). It previews how the CSS the dev server serves would be split with your options, and shows the report of the last production build: the parts with their sizes, the parts kept below `minSize`, the layers, the warnings, and a viewport slider that shows what a screen downloads. Set `devtools: false` to turn it off ([#25](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/pull/25))
- The DevTools tab uses the project icon ([#23](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/pull/23))

### 📖 Documentation

- Project icon, and a centered README header with a link to the live demo ([#23](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/pull/23))

### 🏡 Chore

- Redesign the playground and run it with UnoCSS and the module defaults ([#23](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/pull/23))

### ❤️ Contributors

- AndrewBogdanovTSS <andrewbogdanov@ukr.net>

## v0.2.0

[compare changes](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/compare/v0.1.1...v0.2.0)

### ⚠️ Breaking changes

- The CSS of async chunks (pages, layouts, lazy components) is no longer split by default. Set `asyncChunks: true` to split it as before.
- `minSize` defaults to 1024 bytes (was 100).

### 🚀 Enhancements

- `asyncChunks` option: split the CSS of pages, layouts and lazy components too, off by default
- `awaitParts` option: hold client-side navigation until the new page's matching parts are loaded, on by default, used with `asyncChunks: true` ([8b31bad](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/8b31bad))

### 🩹 Fixes

- Extract small parts that override extracted parts ([3207721](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/3207721))
- Cut interleaved parts into segments that keep the source order ([526186f](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/526186f))
- Keep the cascade position, media and lifecycle of every source's parts ([8b31bad](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/8b31bad))
- Move no layered content when the layer order can not be declared ([9ace996](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/9ace996))
- Give nested layers the group of their most specific selector ([bd8b198](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/bd8b198))

### 📖 Documentation

- Keep media parts out of a service worker precache ([5c3cb4f](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/5c3cb4f))

### 🏡 Chore

- Drop AI author from changelog contributors ([1498080](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/1498080))

### ✅ Tests

- Build e2e fixtures without sourcemaps and server minification ([c34bcef](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/c34bcef))

### 🤖 CI

- Deploy the playground to GitHub Pages ([de3573a](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/de3573a))

### ❤️ Contributors

- AndrewBogdanovTSS <andrewbogdanov@ukr.net>

## v0.1.1

[compare changes](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/compare/v0.1.0...v0.1.1)

### 🚀 Enhancements

- **layers:** Accept an array of layer names as a shorthand for split ([e38d77b](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/e38d77b))

### 🏡 Chore

- Add test:browser script to install Chromium for e2e tests ([3388dee](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/3388dee))

### 🤖 CI

- **release:** Publish via npm trusted publishing ([bbc1d93](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/bbc1d93))

### ❤️ Contributors

- AndrewBogdanovTSS <andrewbogdanov@ukr.net>

## v0.1.0


### 🚀 Enhancements

- **core:** Split CSS by media queries and cascade layers ([608a10f](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/608a10f))
- Nuxt 4 integration ([3b39b5f](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/3b39b5f))
- Per-part size limits, gzip unit, merging of small media parts, maxSize ([3646b49](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/3646b49))

### 🩹 Fixes

- **core:** Order parts by the declarations they override ([3e591a1](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/3e591a1))

### 📖 Documentation

- README ([4688b34](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/4688b34))

### 🏡 Chore

- Scaffold Nuxt 4 module ([e356f68](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/e356f68))
- **playground:** Cascade layers demo ([3539eee](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/3539eee))
- Migrate to pnpm 12 ([0e4b87a](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/0e4b87a))
- Require Node.js 24, run CI on Node.js 26 ([dd15413](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/dd15413))
- Pin Node.js and pnpm with mise ([0302218](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/0302218))

### ✅ Tests

- UnoCSS fixture ([eead5c9](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/eead5c9))
- UnoCSS preset-wind3 fixture ([cb9dc8e](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/cb9dc8e))
- UnoCSS preset-mini fixture ([2c456c6](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/2c456c6))
- Run e2e test files in parallel ([58a0782](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/58a0782))

### 🤖 CI

- Prepare types before building the package ([e701a03](https://github.com/AndrewBogdanovTSS/nuxt-css-splitter/commit/e701a03))

### ❤️ Contributors

- AndrewBogdanovTSS <andrewbogdanov@ukr.net>

