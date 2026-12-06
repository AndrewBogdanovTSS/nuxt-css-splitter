<template>
  <main>
    <h1 class="title">
      Home
    </h1>
    <div id="box">
      Box
    </div>
    <NuxtLink to="/lazy">lazy</NuxtLink>
  </main>
</template>

<style>
#box { background: wheat; color: red; padding: 8px; }
@media (min-width: 1000px) { #box { background: darkmagenta; color: lightblue; padding: 16px; border-radius: 8px; } }
@media (min-width: 2000px) { #box { background: red; color: white; padding: 32px; border-radius: 16px; } }
</style>
