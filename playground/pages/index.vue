<template>
  <main>
    <h1 class="mb-4 text-2xl font-bold lg:text-4xl">
      nuxt-css-splitter
    </h1>

    <div class="card">
      <h2 class="card-title">
        Settings of this playground
      </h2>
      <p>
        UnoCSS (<code>preset-wind4</code>) with the defaults of the module
        (<span class="badge bg-sky-100">asyncChunks: false</span>
        <span class="badge bg-sky-100">minSize: 1024</span>), and the stable UnoCSS layers in a file of their own.
        A <code>safelist</code> adds a hundred utilities with every breakpoint variant, as a big app would have.
      </p>
      <p class="mt-2 text-slate-500">
        The <code>print:</code> rules weigh less than <code>minSize</code>: they stay in the app CSS instead of
        costing a request.
      </p>
    </div>

    <div class="card">
      <h2 class="card-title">
        Media queries
      </h2>
      <div
        id="box"
        class="rounded bg-amber-100 p-2 text-amber-900 md:bg-violet-700 md:p-4 md:text-violet-100 2xl:bg-red-600 2xl:p-8 2xl:text-white print:bg-white print:text-black"
      >
        Amber on phones, violet from 768px (<code>md:</code>), red from 1536px (<code>2xl:</code>).
        Each breakpoint is a file that only loads when its query matches.
      </div>
    </div>

    <div class="card">
      <h2 class="card-title">
        Cascade layers
      </h2>
      <p class="md:hidden">
        Phone: the <code>md:</code>, <code>lg:</code>, <code>xl:</code> and <code>2xl:</code> files are not loaded.
      </p>
      <p class="hidden md:block">
        Wider screen: the files of the matching breakpoints are loaded.
      </p>
      <p class="text-slate-500">
        UnoCSS layers <code>properties</code>, <code>theme</code> and <code>base</code> share
        <code>layer.stable.*.css</code>: it keeps its URL when the app changes.
      </p>
    </div>

    <!-- No prefetch: the page CSS shows up in the list on navigation, not when the link is visible. -->
    <NuxtLink
      id="to-lazy"
      to="/lazy"
      no-prefetch
      class="mb-4 inline-block text-sky-700"
    >
      Lazy page: its CSS is an async chunk →
    </NuxtLink>
  </main>
</template>
