<script setup lang="ts">
const { ready, async: pageFiles } = useStylesheets()
</script>

<template>
  <div>
    <section class="flex flex-col items-center gap-5 py-10 text-center">
      <span class="rounded-full border border-line px-3 py-0.5 text-[13px] text-dim font-medium">asyncChunks: false</span>
      <h1 class="text-[clamp(32px,5vw,48px)] leading-[1.1] tracking-[-0.02em]">
        A lazy page
      </h1>
      <p class="m-0 max-w-[620px] text-lg text-dim">
        Vite loaded the CSS of this page when you navigated here. Its media query is still inside it: the module
        left the file as it is.
      </p>
    </section>

    <main class="grid grid-cols-[minmax(0,1fr)] gap-4 pb-12">
      <section class="section-card">
        <h2 class="section-title">
          The CSS of this page
        </h2>
        <p class="section-text">
          Wider than 1000px, the box below turns green: the rule comes from the page file, not from a split part.
        </p>
        <div
          id="lazy"
          class="mb-5"
        >
          Styled by <code>&lt;style&gt;</code> in <code>pages/lazy.vue</code>.
        </div>
        <ul
          v-if="ready"
          class="m-0 grid gap-2 p-0 list-none"
        >
          <CssFileRow
            v-for="file in pageFiles"
            :key="file.file"
            :file="file"
          >
            <span class="badge-off">async chunk, not split</span>
          </CssFileRow>
        </ul>
        <pre><code>&lt;style&gt;
#lazy { background: wheat; }
@media (min-width: 1000px) { #lazy { background: green; } }
&lt;/style&gt;</code></pre>
      </section>

      <NuxtLink
        to="/"
        class="btn justify-self-start"
      >
        <AppIcon name="back" /> Back home
      </NuxtLink>
    </main>
  </div>
</template>

<style>
#lazy { padding: 12px; border-radius: 6px; color: #7c2d12; background: #fde68a; }
@media (min-width: 1000px) { #lazy { padding: 20px; color: #ecfdf5; background: #047857; } }
</style>
