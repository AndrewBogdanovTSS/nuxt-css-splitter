<template>
  <main>
    <h1 class="mb-4 text-2xl font-bold lg:text-4xl">
      Lazy page
    </h1>
    <div class="card">
      <div id="lazy">
        The styles of this page, media queries included, are in its own CSS file, which Vite loads
        on navigation. With <code>asyncChunks: false</code> (the default) the module leaves it as it is:
        see the list below, the page file has no split parts.
      </div>
    </div>
    <NuxtLink
      to="/"
      class="mb-4 inline-block text-sky-700"
    >
      ← home
    </NuxtLink>
  </main>
</template>

<style>
#lazy { background: wheat; color: #7c2d12; padding: 8px; border-radius: 4px; }
@media (min-width: 1000px) { #lazy { background: darkmagenta; color: lightblue; padding: 16px; border-radius: 8px; } }
</style>
