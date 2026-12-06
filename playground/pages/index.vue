<template>
  <main>
    <h1 class="title fade-in">
      nuxt-css-splitter
    </h1>

    <div class="card">
      <h2 class="card__title">
        Media queries
      </h2>
      <div id="box">
        Wheat below 1000px, purple from 1000px, red from 2000px.
      </div>
    </div>

    <div class="card">
      <h2 class="card__title">
        Cascade layers
      </h2>
      <p class="u-mobile-only">
        Mobile: <code>layer.ui.w-gte-768px.*.css</code> is not loaded.
      </p>
      <p class="u-desktop-only">
        Desktop: <code>layer.ui.w-gte-768px.*.css</code> is loaded.
      </p>
      <p class="u-muted">
        Layer files keep their URL when only the app CSS changes. See <code>assets/main.css</code>.
      </p>
    </div>

    <LoadedStylesheets />

    <NuxtLink to="/lazy">
      Lazy page (CSS loaded on navigation)
    </NuxtLink>
  </main>
</template>

<style>
#box { background: wheat; color: red; padding: 8px; }
@media (min-width: 1000px) { #box { background: darkmagenta; color: lightblue; padding: 16px; border-radius: 8px; } }
@media (min-width: 2000px) { #box { background: red; color: white; padding: 32px; border-radius: 16px; } }
</style>
