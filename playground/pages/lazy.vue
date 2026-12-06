<template>
  <main>
    <div id="lazy">
      Lazy page
    </div>
    <NuxtLink to="/">home</NuxtLink>
  </main>
</template>

<style>
#lazy { background: wheat; color: red; }
@media (min-width: 1000px) { #lazy { background: darkmagenta; color: lightblue; padding: 16px; border-radius: 8px; } }
</style>
