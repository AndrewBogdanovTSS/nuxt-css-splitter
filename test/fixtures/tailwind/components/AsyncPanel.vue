<template>
  <section class="async-panel">
    Async
  </section>
</template>

<style>
/* A lazy component: its CSS is an async chunk, not split by default (asyncChunks: false). */
.async-panel { background-color: rgb(245, 222, 179); }
@media (min-width: 48rem) {
  .async-panel { background-color: rgb(0, 128, 0); }
}
</style>
