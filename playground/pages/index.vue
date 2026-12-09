<script setup lang="ts">
const { ready, media, layers, width, total, downloaded } = useStylesheets()

const installCommand = 'npx nuxt module add nuxt-css-splitter'
const copied = ref(false)
const copyInstall = async () => {
  await navigator.clipboard.writeText(installCommand)
  copied.value = true
  setTimeout(() => (copied.value = false), 1500)
}

const percent = computed(() => total.value ? Math.round(downloaded.value / total.value * 100) : 0)
const print = () => window.print()
</script>

<template>
  <div>
    <section class="flex flex-col items-center gap-5 pb-10 pt-16 text-center">
      <div class="relative grid place-items-center">
        <div
          class="hero-glow"
          aria-hidden="true"
        />
        <AppLogo
          variant="logo"
          :size="192"
          class="hero-logo relative text-strong"
        />
      </div>
      <span class="rounded-full border border-line px-3 py-0.5 text-[13px] text-dim font-medium">Nuxt 4 · Media queries · Cascade layers</span>
      <h1 class="max-w-[760px] text-[clamp(36px,6vw,60px)] leading-[1.1] tracking-[-0.02em]">
        Ship only the CSS<br><span class="text-primary">the screen needs</span>
      </h1>
      <p class="m-0 max-w-[620px] text-lg text-dim">
        A Nuxt module that moves media queries and cascade layers of your production CSS to files of their own,
        and loads them only when they apply.
      </p>
      <div class="flex flex-wrap justify-center gap-3">
        <a
          class="btn-primary"
          href="https://github.com/AndrewBogdanovTSS/nuxt-css-splitter#setup"
        >Get started <AppIcon name="arrow" /></a>
        <button
          type="button"
          class="btn font-normal font-mono"
          :aria-label="`Copy ${installCommand}`"
          @click="copyInstall"
        >
          {{ installCommand }}
          <AppIcon
            :name="copied ? 'check' : 'copy'"
            :class="{ 'text-primary': copied }"
          />
        </button>
      </div>

      <div
        v-if="ready"
        id="css-total"
        class="mt-4 w-full max-w-[620px] border border-line rounded-lg bg-muted p-5 text-left"
      >
        <p class="m-0 text-dim">
          This screen downloaded
        </p>
        <p class="m-0 text-3xl text-strong font-medium font-heading">
          {{ formatSize(downloaded) }} <span class="text-lg text-dim">of {{ formatSize(total) }} of app CSS</span>
        </p>
        <div class="my-3 h-2 overflow-hidden rounded-full bg-accented">
          <div
            class="h-full rounded-full bg-primary transition-all duration-500"
            :style="{ width: `${percent}%` }"
          />
        </div>
        <p class="m-0 text-sm text-dim">
          Widen the window: the parts of the matching breakpoints are downloaded as they start to apply.
        </p>
      </div>
    </section>

    <main class="grid grid-cols-[minmax(0,1fr)] gap-4 pb-12">
      <section class="section-card">
        <h2 class="section-title">
          Media queries load when they match
        </h2>
        <p class="section-text">
          Each <code>@media</code> block of the app CSS moves to a file of its own, inserted when <code>matchMedia</code>
          matches, on resize and rotation too. A phone never downloads the desktop rules. This page uses
          <a href="https://unocss.dev/">UnoCSS</a>, and a <code>safelist</code> adds a hundred utilities with every breakpoint variant, as a big app would have.
        </p>
        <div
          id="box"
          class="mb-5 rounded-lg border-2 border-amber-500 border-solid bg-amber-500/16 p-3 text-strong md:border-sky-500 md:bg-sky-500/16 md:p-5 2xl:border-primary 2xl:bg-primary/16 2xl:p-8 print:bg-white print:text-black"
        >
          <strong>Viewport: {{ width }}px ({{ width / 16 }}rem).</strong>
          Amber on phones, blue from <code>md:</code> (48rem), green from <code>2xl:</code> (96rem).
        </div>
        <ul
          v-if="ready"
          class="m-0 grid gap-2 p-0 list-none"
        >
          <CssFileRow
            v-for="file in media"
            :key="file.file"
            :file="file"
          >
            <span class="badge-off font-mono">{{ file.media }}</span>
          </CssFileRow>
        </ul>
        <pre><code>&lt;div class="p-3 md:p-5 2xl:p-8"&gt;
<span class="text-dim">/* (width>=48rem) → entry.w-gte-48rem.[hash].css, loaded from 768px on */</span></code></pre>
      </section>

      <section class="section-card">
        <h2 class="section-title">
          Stable layers stay cached
        </h2>
        <p class="section-text">
          UnoCSS writes its output in cascade layers. <code>properties</code>, <code>theme</code> and <code>base</code>
          rarely change, so they share one content-hashed file that keeps its URL, and its browser cache, across deployments.
          The module declares the layer order at the top of the app CSS, so loading order does not change the cascade.
        </p>
        <ul
          v-if="ready"
          class="m-0 grid gap-2 p-0 list-none"
        >
          <CssFileRow
            v-for="file in layers"
            :key="file.file"
            :file="file"
          >
            <span class="badge-off">blocking</span>
          </CssFileRow>
        </ul>
        <pre><code>cssSplitter: {
  layers: {
    split: { stable: ['properties', 'theme', 'base'] },
  },
}</code></pre>
      </section>

      <section class="section-card">
        <h2 class="section-title">
          Small parts stay in place
        </h2>
        <p class="section-text">
          A part under <code>minSize</code> (1024 bytes by default) stays in its source: an extra request for a few rules
          costs more than it saves. The <code>print:</code> rules of this page are such a part, and the box above still
          turns white in the print preview.
        </p>
        <button
          type="button"
          class="btn"
          @click="print"
        >
          <AppIcon name="print" /> Print preview
        </button>
        <pre><code>cssSplitter: {
  minSize: 1024, <span class="text-dim">// bytes of the minified part file, the default</span>
}</code></pre>
      </section>

      <section class="section-card">
        <h2 class="section-title">
          Page CSS is left alone
        </h2>
        <p class="section-text">
          Pages, layouts and lazy components get CSS files of their own, loaded on navigation. They are usually small,
          and their parts would cost requests on every navigation, so by default the module leaves them as they are.
        </p>
        <!-- No prefetch: the page CSS is downloaded on navigation, not when the link is visible. -->
        <NuxtLink
          id="to-lazy"
          to="/lazy"
          no-prefetch
          class="btn"
        >
          Open a lazy page <AppIcon name="arrow" />
        </NuxtLink>
        <pre><code>cssSplitter: {
  asyncChunks: true, <span class="text-dim">// split the CSS of pages and lazy components too</span>
}</code></pre>
      </section>
    </main>
  </div>
</template>

<style scoped>
.hero-logo {
  width: min(192px, 50vw);
  height: auto;
  /* Optical centering: the three joined pieces sit on the axis of the text, the loose one sticks out to the right. */
  translate: 13% 0;
}

/* A green glow behind the logo that slowly breathes. */
.hero-glow {
  position: absolute;
  /* Wider than tall, centered on the loose green piece: 36% right of the box center
     (13% of the logo's shift plus 23% of the piece), 17% up. */
  inset: -42% -81% -8% -9%;
  border-radius: 50%;
  /* Fades to a transparent green, not to `transparent`: no grey ring at the edge in the light theme. */
  background: radial-gradient(
    closest-side,
    color-mix(in srgb, var(--primary) 40%, transparent),
    color-mix(in srgb, var(--primary) 12%, transparent) 50%,
    color-mix(in srgb, var(--primary) 0%, transparent)
  );
  filter: blur(40px);
  pointer-events: none;
  animation: hero-glow 8s ease-in-out infinite;
}

@keyframes hero-glow {
  0%, 100% { opacity: 0.5; transform: scale(0.85); }
  50% { opacity: 1; transform: scale(1.08); }
}

@media (prefers-reduced-motion: reduce) {
  .hero-glow { animation: none; opacity: 0.8; }
}
</style>
