<h1 align="center">nuxt-css-splitter</h1>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
    <img src=".github/assets/logo-light.svg" width="120" alt="nuxt-css-splitter logo">
  </picture>
</p>

<p align="center">
  <a href="https://npmjs.com/package/nuxt-css-splitter"><img src="https://img.shields.io/npm/v/nuxt-css-splitter/latest.svg?style=flat&colorA=020420&colorB=00DC82" alt="npm version"></a>
  <a href="https://npmjs.com/package/nuxt-css-splitter"><img src="https://img.shields.io/npm/l/nuxt-css-splitter.svg?style=flat&colorA=020420&colorB=00DC82" alt="License"></a>
  <a href="https://nuxt.com"><img src="https://img.shields.io/badge/Nuxt-020420?logo=nuxt.js" alt="Nuxt"></a>
</p>

<p align="center">
  <a href="https://andrewbogdanovtss.github.io/nuxt-css-splitter/"><strong>Live demo</strong></a>
</p>

Nuxt 4 module that splits the CSS of your production build by **media queries** and **cascade layers** (`@layer`) into dedicated files, and loads them only when they are needed.

- 📱 **Media queries**: `@media (min-width: 1024px) { … }` moves to its own file, which mobile devices never download.
- 🧱 **Cascade layers**: stable layers (`theme`, `base`, `reset`) get their own content-hashed files, so they stay in the browser cache across deployments. Equal layers of different CSS chunks share one file.
- 🔀 **Layer × media**: `@layer utilities { @media (min-width: 48rem) { … } }` is split by both.
- ⚙️ **Load strategies**: `js` (on `matchMedia`), `link` (native `media` attribute), `blocking`, `async`, `idle`.
- 🛡️ **Safe**: wrappers (`@layer`, `@supports`, nesting) are kept, the layer order is preserved, and a cascade check warns when moving a rule changes which declaration wins.
- 🎯 **Global CSS first**: by default only the CSS loaded with the app (global CSS, Tailwind CSS, UnoCSS) is split, the CSS of pages and lazy components can be split too (`asyncChunks`).
- 🚀 **SSR, prerender, `nuxt generate`, `ssr: false`**, `baseURL` and `cdnURL`, client-side navigation (lazily loaded CSS).

## How it works

1. During `nuxt build`, a client-only Vite plugin rewrites the CSS assets of the app entry (and, with `asyncChunks: true`, of pages, layouts and lazy components) right before they are written (`generateBundle`): matching `@media` / `@layer` blocks move to new files next to the source, and a manifest records which parts belong to which source file.
2. Nitro copies the final files and serves them as usual (no post-processing of `.output`).
3. A Nitro plugin (`render:html`) renders the parts that are loaded by `<link>` (`link` / `blocking` strategies) right after their source stylesheet, and inlines a small loader (~2.9 kB) before the first stylesheet.
4. The loader watches `<link rel="stylesheet">` tags (including the ones Vite adds when a lazy page is loaded, with `asyncChunks: true`) and inserts the remaining parts right after their source, when their media query matches.

Every part is inserted right after its source stylesheet, so the order between CSS files of the page is the same as before. More precisely:

- Each source gets its own part links. When two sources share a part file (equal layers), it is linked after both: the browser downloads it once, and both positions in the cascade are kept.
- Parts get the `media`, `rel` and `title` of their source: the parts of `<link media="print">` only apply to print.
- When a source link is removed, its parts are removed too, and their pending media listeners are dropped.
- With `asyncChunks: true`, on client-side navigation the new page is shown once its parts whose media matches are loaded, the same way Vite waits for the page's own CSS (`awaitParts`). A part that fails to load is logged and does not block the navigation.

### Order of parts

All blocks with the same media query (and layer) of a file go into one part, so the parts are ordered by their declarations: a part is loaded after every part whose declarations of the same property it used to override (same cascade layer, same importance). For example, UnoCSS (`preset-wind3`) outputs a shortcut with a `md:` variant before the `sm:` utilities; the `md:` part is still loaded after the `sm:` part, so `sm:text-base md:text-lg` keeps working. Parts that do not depend on each other keep their order of first appearance.

When two parts interleave both ways, one of them is cut into segments, each one a file with the same media query (and layer):

```css
@media (min-width: 640px) { .x { color: blue } }
@media (min-width: 768px) { .y { color: red } }
@media (min-width: 640px) { .z { color: green } }
```

becomes three files loaded in this order: `640px` (`.x`), `768px` (`.y`), `640px` (`.z`), so an element with `x y z` stays green. The build report says why a segment has its own file (`own file: interleaved with @media (min-width: 768px) in the source`).

Declarations under media queries that can never match together do not depend on each other: `(max-width: 767.9px)` and `(min-width: 768px)`, `(hover: hover)` and `(hover: none)`, `print` and `screen`. Their parts are not ordered, cut into segments or [moved despite `minSize`](#minsize) because of each other. The module compares width and height ranges (exact bounds, fractional pixels; `em` / `rem` only with `em` / `rem`), media types and discrete features (`hover`, `pointer`, `any-hover`, `any-pointer`, `prefers-color-scheme`, `prefers-reduced-motion`, `forced-colors`, `orientation`). Anything else, `not` included, counts as "may match together", so the check stays safe.

#### `orderCheck: 'selector'`

By default (`orderCheck: 'property'`) selectors are not compared, because different classes of one element override each other. With utility CSS this keeps many parts in order: UnoCSS outputs each of its layers (shortcuts, utilities, ...) as its own sequence of `@media` blocks, so a breakpoint often appears several times, interleaved with others, and becomes several files.

`orderCheck: 'selector'` only orders declarations of rules with the same selector. Parts are fewer and bigger, and small parts stay in the source, but the result is **not safe**: an element with the shortcut `card` (`md:px-4`) and the utility `lt-lg:px-8` has `px-8` at 800px today; once the `md:` part loads after the `lt-lg:` part, it gets `px-4`. The [cascade check](#cascade-check) does not see it either, since it compares equal selectors. Use it only when a later layer never mixes with variant utilities of an earlier layer on one element, or when the layers are real CSS `@layer`s. The build report and the DevTools tab list every pair of parts the default check would have kept in order and that now loads the other way round (`⚠ order … @media (min-width: 768px) now loads after @media (max-width: 1023.9px)`).

## Setup

```bash
npx nuxt module add nuxt-css-splitter
```

or

```bash
pnpm add -D nuxt-css-splitter
```

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ['nuxt-css-splitter'],
})
```

With the defaults, media queries of the CSS loaded with the app are split and loaded with `matchMedia` (`print` uses a native `<link media="print">`), cascade layers are not split, and the CSS of pages and lazy components is left as it is (see [Async chunks](#async-chunks)).

> The module only works in production builds (`nuxt build`, `nuxt generate`). Nothing is split in `nuxt dev`: the [Nuxt DevTools tab](#nuxt-devtools) previews what the build would do.

## Options

```ts
export default defineNuxtConfig({
  modules: ['nuxt-css-splitter'],
  cssSplitter: {
    // Parts smaller than this stay in the source file (see "Size limits").
    minSize: 1024,
    // Parts bigger than this are split into several files. Off by default.
    maxSize: Infinity,
    // 'bytes' (UTF-8 bytes of the part file) | 'gzip'
    sizeUnit: 'bytes',

    media: {
      enabled: true,
      // 'js': loaded only when the query matches (saves bandwidth)
      // 'link': <link media="…">, the browser downloads it with a low priority, no JS needed
      // 'auto': 'js' per part, render-blocking unless it only holds :hover rules (see "Layout shift")
      strategy: 'js',
      // the first match wins, its missing fields come from `media`
      overrides: [{ match: 'print', strategy: 'link' }],
      // js parts that match while the page loads hold the first paint (see "Layout shift")
      renderBlocking: false,
      // <link rel="preload" as="style" media="…"> for js parts in the server HTML
      preload: false,
      // strings (substring), RegExps or functions, matched against the normalized query
      include: [],
      exclude: [/prefers-color-scheme/],
      // override minSize / maxSize for media parts
      minSize: undefined,
      maxSize: undefined,
      // merge media parts smaller than minSize instead of keeping them in the source
      // (true: parts loaded at the same widths, 'strategy': any parts of one load strategy)
      mergeSmall: false,
    },

    layers: {
      enabled: true,
      // 'all' | ['theme', 'base'] | { stable: ['theme', 'base'], ui: ['components'] }
      split: 'all',
      // 'blocking' | 'async' | 'idle'
      strategy: 'blocking',
      strategies: { animations: 'idle' },
      // also split media queries inside extracted layers into `layer × media` files
      combineWithMedia: true,
      // override minSize / maxSize for layer parts (layer × media parts included)
      minSize: undefined,
      maxSize: undefined,
    },

    // 'warn' | 'error' | false
    cascadeCheck: 'warn',
    // 'property' | 'selector': which declarations keep parts in order (see "Order of parts")
    orderCheck: 'property',
    // Also split the CSS of pages, layouts and lazy components (see "Async chunks").
    asyncChunks: false,
    // With asyncChunks: hold client-side navigation until the new page's matching parts are loaded.
    awaitParts: true,
    // Turn off Nuxt `features.inlineStyles`, so page CSS is linked (and can be split).
    disableInlineStyles: true,
    // Print what was split after the client build.
    report: true,
    // "CSS Splitter" tab in Nuxt DevTools (dev only), and the build report it shows.
    devtools: true,
  },
})
```

`media: false` and `layers: true` are shorthands. `layers: ['lazy', 'deferred']` is a shorthand for `layers: { split: ['lazy', 'deferred'] }`: only the listed layers are extracted.

### Load strategies

| Strategy | How | Use for |
|---|---|---|
| `js` | The loader inserts `<link media="…">` when `matchMedia(query)` matches, now or later (resize, rotation). | Media queries in mobile-first CSS: devices that never match never download the file. |
| `link` | `<link rel="stylesheet" media="…">` rendered by the server. The browser downloads it with a low priority and does not block rendering when the query does not match. | `print`, or when you want no JavaScript involved. |
| `blocking` | A regular `<link rel="stylesheet">` rendered right after the source. | Layers: you only want caching and deduplication. |
| `async` | Inserted by the loader right away, does not block rendering. | Non-critical layers (may cause a flash of unstyled content). |
| `idle` | Inserted by the loader in `requestIdleCallback`. | Animations, widgets below the fold. |

### Layout shift: `renderBlocking` and `preload`

A `js` part is inserted by a script, and browsers do not wait for a script-inserted stylesheet before the first paint. A matching part that changes the layout (`min-width` rules on desktops, `max-width` rules on phones) is applied after the first paint, which can cause a layout shift. Measured in headless Chromium, with the stylesheet answered after 2 s:

| How the `<link>` reached `<head>` | First paint | CSS loaded |
|---|---|---|
| Parser (server HTML, `link` strategy) | 2108 ms | 2041 ms |
| Script (`js` strategy) | 36 ms | 2022 ms |
| Script + `blocking="render"` (`js` + `renderBlocking`) | 2032 ms | 2017 ms |

Two options of the `js` strategy, for every media part or per override:

```ts
cssSplitter: {
  media: {
    overrides: [
      { match: 'print', strategy: 'link' },
      // width parts change the layout: block the first paint, download them early
      { match: /width/, renderBlocking: true, preload: true },
      // `(hover: hover)` parts only hold `:hover` rules: plain `js` is fine
    ],
  },
}
```

- **`renderBlocking`**: the loader sets `blocking="render"` on a part that matches while the page is loading, so the first paint waits for it, like a stylesheet of the server HTML. A part that does not match is never downloaded. Parts inserted later (resize, rotation, lazy chunks with `asyncChunks`) never block. Browsers without `blocking` support (Firefox before 162, Firefox for Android, Safari before 18.2) apply the part after the first paint, as without the option: never worse than plain `js`.
- **`preload`**: the server renders `<link rel="preload" as="style" href="…" media="…">` for the part, after the source link and its server-rendered parts. The browser's preload scanner starts the download while the HTML is parsed, and only for the parts whose `media` matches. The stylesheet the loader inserts reuses that response: `crossorigin` is copied from the source link, so the file is fetched once. Preload links are marked `data-css-splitter-preload`. No CSP nonce is needed on `<link>`.

Which one to use:

| Setup | First paint | Non-matching parts | Needs JS |
|---|---|---|---|
| `link` | waits for matching parts | downloaded at low priority | no |
| `js` + `renderBlocking` + `preload` | waits for matching parts, shortest path | never downloaded | yes |
| `js` + `renderBlocking` | waits for matching parts | never downloaded | yes |
| `js` + `preload` | does not wait: a shorter shift window, not removed | never downloaded | yes |
| `js` | does not wait | never downloaded | yes |

#### `strategy: 'auto'`

Not every part changes the layout. With `strategy: 'auto'` (for every media part, or in an override), the build looks at each part:

- every rule has `:hover`, `:focus-visible` or `:active` in each of its selectors (UnoCSS `@hover:`, Tailwind `hover:` under `@media (hover: hover)`): the part cannot change the first paint and goes on plain `js`;
- anything else (`:not(:hover)`, `@font-face`, a rule without interaction) goes on `js` + `renderBlocking`.

`preload` still comes from the options. The report shows the choice (`[js, render-blocking, auto: layout]`, `[js, auto: interaction-only]`), the DevTools tab too.

The build report shows the flags next to the strategy (`[js, render-blocking, preload]`) and sums, for a phone, a tablet, a laptop and a desktop, the gzip size of the CSS loaded with the app that is render-blocking, applied after the first paint and downloaded unused. The DevTools tab shows the same split at any width, with a mouse or on a touch screen (`hover` / `pointer` queries).

## Async chunks

Nuxt loads pages, layouts and lazy components (`<LazyFoo>`, `defineAsyncComponent`) on demand, and Vite gives each of them its own CSS file. By default (`asyncChunks: false`) these files are left as they are, and only the CSS that is loaded with the app is split: global CSS (`css: [...]`), Tailwind CSS, UnoCSS, the styles of `app.vue` and of the components it imports.

The CSS of a page is usually small: its parts would save a few hundred bytes and cost extra requests on every navigation. Set `asyncChunks: true` when your pages or lazy components carry big media queries or layers:

```ts
cssSplitter: {
  asyncChunks: true,
}
```

Then the loader adds the parts of a lazily loaded file right after it, and client-side navigation waits for the ones whose media matches (`awaitParts: false` turns that off). The CSS of the page a visitor lands on is split as well, as it is rendered by the server.

The build report says how many async CSS files were left as they are.

## Size limits

Sizes are measured on the file a part would become (wrappers such as `@media`, `@layer`, `@supports` included), in UTF-8 bytes, or in gzip bytes with `sizeUnit: 'gzip'`. They are measured after Vite has minified the CSS. The default `minSize` is 1024 bytes.

### `minSize`

A part smaller than `minSize` stays in its source file: an extra request for a few rules costs more than it saves.

A part that stays in the source is loaded before every extracted part. So when a small part overrides an extracted part (`sm:p-4` is extracted, the small `lg:` part has `lg:p-8`), it is extracted anyway, whatever its size, and loaded after that part. The same [ordering rules](#order-of-parts) apply.

Parts extracted to keep the cascade order ignore `minSize`. With utility CSS, where every breakpoint overrides the previous one, raising `minSize` often extracts the same parts: a change from 1024 to 8192 can leave the number of parts unchanged.

`minSize` is compared with the size of one query, all its blocks of the file together. That part can still ship as several files: one per [segment](#order-of-parts) when its blocks interleave with other parts. The build report lists every part moved despite `minSize`, with the parts that forced it:

```
ℹ minSize _nuxt/entry.css: @media (width<=1023.9px) (3.40 kB < minSize 4.10 kB) moved anyway: it used to override @media (width>=768px), @media (hover: hover) and (pointer: fine), which are moved.
```

Left in the source, `(width<=1023.9px)` would load before those parts and lose to them where both match. The DevTools tab shows the same list (**Moved despite minSize**) next to the parts kept in the file. Parts whose queries can never match together do not force each other. To keep such a part in the source, exclude its query (`media.exclude`, which skips the order check for it, so check the result) or try [`orderCheck: 'selector'`](#ordercheck-selector).

```ts
cssSplitter: {
  minSize: 2048,
  media: { minSize: 4096 }, // media parts
  layers: { minSize: 0 }, // layer parts and layer × media parts
}
```

`minSize` (and `maxSize`) can also be a function of the part. When it returns `undefined`, the `media` / `layers` value is used, then the default:

```ts
cssSplitter: {
  minSize: part => part.media === 'print' ? 0 : undefined,
}
```

The part is `{ layer?: string, media?: string, merged?: boolean }`, where `layer` is the name of the layer group (file).

### `media.mergeSmall`

With `media.mergeSmall: true`, the media parts of a file that are smaller than `minSize` are merged instead of staying in the source, when they load at the same screen widths. The widths are compared with a mouse and on a touch screen, in light and dark mode, and in print, so no device downloads a merged part it would not have loaded before:

- `(min-width: 768px)` and `(min-width: 48em)` are merged, `(max-width: 767.9px)` goes to another part;
- `(hover: hover) and (pointer: fine)` and `(hover) and (pointer: fine)` are merged;
- `(forced-colors: active)` and `(prefers-reduced-motion: reduce)` match at no width of a regular screen, so they are merged with each other: a device with one of these settings downloads the rules of both;
- a query with a feature the module does not know (`(scan: interlace)`) is not merged.

Only parts of the same layer group, the same load strategy and the same `renderBlocking` / `preload` flags are merged. Every rule keeps its own `@media` wrapper, so it only applies when its own query matches. When the merged part is still smaller than `minSize`, the parts stay in the source.

With `mergeSmall: 'strategy'`, the devices the queries match do not matter, only the layer group, the load strategy and the flags:

```css
@media (min-width: 640px) { .a { … } }  /* 60 B */
@media (min-width: 768px) { .b { … } }  /* 80 B */
```

becomes one file `entry.w-gte-640px-w-gte-768px.[hash].css`, loaded when `(min-width: 640px), (min-width: 768px)` matches. `.b` still applies only from 768px on, but a device between 640px and 768px downloads it too, which is the price of the saved request. With utility CSS, `(max-width: 1440px)`, `(forced-colors: active)` and `(hover: hover) and (pointer: fine)` can end up in one part that phones and desktops both load. The build report lists the screen widths that load each merged part, with a mouse and on a touch screen (`merged, loaded at mouse: all widths, touch: 0-1440px`): a part loaded at every width saves nothing.

> Before 0.4.0, `mergeSmall: true` merged by load strategy only. Set `mergeSmall: 'strategy'` to keep that behavior.

### `maxSize`

A part bigger than `maxSize` is split into consecutive files of about the same size, each with the same wrappers (`@layer base { … }`, `@media … { … }`). They have the same load strategy and are inserted one after another, so the cascade does not change. A single style rule is never split, so a file can still be bigger than `maxSize`.

Splitting a part does not reduce what is downloaded, and since the boundaries between files move when the content changes, it does not help caching much either. Use it when big files are a problem on their own (CDN limits, HTTP/1.1, parsing in one task).

`maxSize` only applies to the parts, not to the source files: their size is decided by Vite (`build.cssCodeSplit`) and Rolldown (`build.rolldownOptions.output.codeSplitting`, CSS follows the JS chunk that imports it).

## Cascade layers

Tailwind CSS v4, UnoCSS (`outputToCssLayers`, tested with `preset-wind4`) and Nuxt UI put their CSS in layers:

```css
@layer theme, base, components, utilities;
@layer theme { :root { --color-blue-600: … } }
@layer base { *, ::before, ::after { box-sizing: border-box } }
@layer utilities { .p-2 { … } @media (width >= 48rem) { .md\:p-8 { … } } }
```

With `layers: true` this becomes:

| File | Content | Changes when |
|---|---|---|
| `entry.[hash].css` | `@layer theme, base, components, utilities;` + unlayered CSS | the app changes |
| `layer.theme.[hash].css` | `@layer theme { … }` | design tokens change |
| `layer.base.[hash].css` | `@layer base { … }` | almost never |
| `layer.utilities.[hash].css` | `@layer utilities { … }` | utilities change |
| `layer.utilities.w-gte-48rem.[hash].css` | `@layer utilities { @media (width >= 48rem) { … } }`, loaded on wide screens only | responsive utilities change |

File names of the parts only depend on their own content, so `layer.base.*.css` keeps its URL (and its browser cache) when you change a component.

Nested layers go to the group of the most specific selector: with `split: { base: ['base'], reset: ['base.reset'] }`, `@layer base { @layer reset { … } }` goes to `layer.reset.*.css` and the rest of `base` to `layer.base.*.css`.

### The layer order is preserved

The order of cascade layers is the order in which their names first appear. Moving `@layer base { … }` to a file loaded after the source could change it. So whenever layered content is moved, the module declares the full layer order at the top of the source (`@layer theme, base, components, utilities;`), and the order no longer depends on which file loads first.

Anonymous layers (`@layer { … }`) are never moved: a moved anonymous layer would be a different layer.

That declaration can not keep the order in two cases, and then no layered content of the file is moved (the report says why):

- an anonymous layer comes before the first appearance of a named layer: the declaration would move the named layer before it;
- a named layer first appears inside a conditional rule (`@media (min-width: 2000px) { @layer a { … } }`): its position depends on the condition, the declaration would make it unconditional. Declare the order at the top yourself (`@layer a, b;`), as Tailwind CSS and UnoCSS do.

> "Cascade layers" here means CSS `@layer`, not [Nuxt layers](https://nuxt.com/docs/getting-started/layers).

## Cascade check

Moving a rule into a file that is loaded later can change which declaration wins:

```css
@media (min-width: 1000px) { .title { color: blue } }
.title { color: red } /* red always won, after the split blue wins on wide screens */
```

The build report lists such declarations (`cascadeCheck: 'warn'`), or the build fails (`cascadeCheck: 'error'`). The check compares equal selectors in the same layer, it does not compute specificity, and it skips rules whose media queries can never match together. Mobile-first CSS (base styles first, `min-width` queries after) has no such conflicts.

## Nuxt DevTools

In `nuxt dev`, Nuxt DevTools gets a **CSS Splitter** tab (also at `/__css-splitter/`, under `app.baseURL`). It shows two reports:

- **Dev preview**: the CSS the dev server serves, split with your options by the same code as the build. The module walks the client module graph from the Nuxt entry: the CSS imported statically (global `css`, UnoCSS's `uno.css`, Tailwind's entry CSS, `<style>` of the app and its components) makes `entry.css`, the CSS of each module loaded with `import()` (pages, layouts, lazy components) makes an async file, split only with `asyncChunks: true`. Each file is minified like the build does (Lightning CSS, or esbuild with `vite.build.cssMinify: 'esbuild'`) before it is measured. It refreshes when a file changes.
- **Last production build**: the report of the last `nuxt build` / `nuxt generate`, with exact sizes. The build stores it in `node_modules/.cache/nuxt-css-splitter/report.json`, not in `.output`.

For every CSS file it lists:

- the parts: media query and / or layer, load strategy, file name, size and gzip size;
- the parts kept in the file because they are smaller than `minSize`, with both sizes, and the parts moved despite `minSize`, with the parts that forced them;
- why a segment has its own file, and why `strategy: 'auto'` picked a strategy;
- with `orderCheck: 'selector'`, the pairs of parts the default check would have kept in order;
- the cascade layers and the file (group) each one is extracted to;
- warnings, such as a layer order that can not be declared at the top of the file, and [cascade conflicts](#cascade-check).

A viewport slider (with `print`, touch screen and `prefers-color-scheme: dark` toggles) shows which parts a screen of that width loads, how many kB it downloads, with and without the split, and how many of them are render-blocking or applied after the first paint (see [Layout shift](#layout-shift-renderblocking-and-preload)). The phone and tablet presets switch to a touch screen (`hover: none`, `pointer: coarse`). Media queries are evaluated by the module, not by the browser: a part whose query uses a feature it does not know is marked as such.

**Dev numbers are estimates.** Dev CSS is not chunked like production CSS: Rollup can group or name async chunks differently, and CSS shared by several pages counts for the first one only. UnoCSS and Tailwind generate CSS for the classes of the modules transformed so far, which the preview transforms, so the CSS is usually close to the build's but not identical. `minSize` / `maxSize` decisions near the limit can differ. Build the app for exact numbers.

The tab needs Nuxt DevTools (`devtools: { enabled: true }`); the route works without it. Turn both off, and stop writing the build report, with:

```ts
export default defineNuxtConfig({
  cssSplitter: { devtools: false },
})
```

## Service workers (PWA)

A service worker that precaches every `.css` file (for example `@vite-pwa/nuxt` with `globPatterns: ['**/*.{js,css,…}']`) downloads all media parts when it installs, also the ones whose query never matches on the device. Leave the media parts out of the precache and cache them when they are requested. Their names contain the query (`entry.w-gte-1000px.[hash].css`), so with the default queries:

```ts
export default defineNuxtConfig({
  pwa: {
    workbox: {
      globPatterns: ['**/*.{js,css,png,svg,ico}'],
      globIgnores: ['**/node_modules/**/*', '**/*.w-gte-*.css', '**/*.w-lte-*.css', '**/*.print.*.css'],
      runtimeCaching: [{
        urlPattern: ({ request }) => request.destination === 'style',
        handler: 'CacheFirst',
      }],
    },
  },
})
```

Adapt the patterns to the queries you split (`slugify` in `src/core/naming.ts` shows how a query becomes a file name). Layer parts (`layer.*.css`) are loaded on every page and can stay in the precache.

## Limitations

- Production builds only (in dev, the [DevTools tab](#nuxt-devtools) shows a preview).
- Inlined `<style>` tags are not split; `disableInlineStyles` (default) makes Nuxt link page CSS instead.
- Nuxt Islands (`<NuxtIsland>`) responses are not handled yet.
- Media queries inside anonymous layers are not split.
- Layered content is not moved out of files whose layer order depends on anonymous layers or conditional rules.
- Specificity is not part of the cascade check.

## Development

```bash
pnpm install
pnpm test:browser    # download Chromium for the e2e tests; again after a playwright-core update
pnpm dev:prepare     # stub the module, prepare the playground
pnpm dev             # run the playground: the DevTools tab previews the split
pnpm dev:build       # build the playground (nothing is split in dev)
pnpm test            # unit + e2e (Playwright, Chromium)
pnpm lint
pnpm build:loader    # after changing src/client/loader.ts
```

## Credits

The idea of extracting media queries into files loaded on demand comes from [css-media-splitter](https://github.com/levchak0910/css-media-splitter) by Levcsák Sándor and [postcss-extract-media-query](https://github.com/SassNinja/postcss-extract-media-query). This module is a new implementation for Nuxt 4.

## License

[MIT](./LICENSE)
