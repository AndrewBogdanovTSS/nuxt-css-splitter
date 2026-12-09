<script setup lang="ts">
const THEME_KEY = 'nuxt-css-splitter-theme'

const { baseURL } = useRuntimeConfig().app

useHead({
  title: 'nuxt-css-splitter playground',
  link: [
    { rel: 'icon', type: 'image/svg+xml', href: `${baseURL}favicon.svg` },
    { rel: 'apple-touch-icon', href: `${baseURL}apple-touch-icon.png` },
    { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
    { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
    { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Outfit:wght@500&display=swap' },
  ],
  // Applies a saved theme before the first paint, so the page doesn't flash the system theme first.
  script: [{ innerHTML: `try{var t=localStorage.getItem('${THEME_KEY}');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}` }],
})

// The theme follows the system until the toggle picks one, saved per browser.
const theme = ref<'light' | 'dark'>()
const toggleTheme = () => {
  theme.value = theme.value === 'dark' ? 'light' : 'dark'
  document.documentElement.dataset.theme = theme.value
  try {
    localStorage.setItem(THEME_KEY, theme.value)
  }
  catch {
    // Storage can be blocked; the theme still applies to this visit.
  }
}

onMounted(() => {
  const picked = document.documentElement.dataset.theme
  theme.value = picked === 'light' || picked === 'dark' ? picked : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  watchStylesheets()
})
</script>

<template>
  <header class="sticky top-0 z-10 border-b border-line bg-base/75 backdrop-blur-[8px]">
    <div class="mx-auto h-16 max-w-5xl flex items-center gap-4 px-4">
      <NuxtLink
        to="/"
        class="inline-flex items-center gap-2 text-lg text-strong font-medium font-heading hover:no-underline"
      >
        <AppLogo :size="28" />
        <span>nuxt-css-<span class="text-primary">splitter</span></span>
      </NuxtLink>
      <nav class="ml-auto flex gap-3 text-sm font-medium md:gap-5">
        <a
          class="text-dim hover:text-strong hover:no-underline"
          href="https://www.npmjs.com/package/nuxt-css-splitter"
        >npm</a>
        <a
          class="text-dim hover:text-strong hover:no-underline"
          href="https://github.com/AndrewBogdanovTSS/nuxt-css-splitter"
        >GitHub</a>
      </nav>
      <button
        type="button"
        class="ml-1 h-9 w-9 grid place-items-center rounded-md border-0 bg-transparent text-lg text-dim cursor-pointer hover:bg-accented hover:text-strong"
        :aria-label="theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'"
        @click="toggleTheme"
      >
        <!-- Shown once mounted: the server can't know the saved or system theme. -->
        <AppIcon
          v-if="theme"
          :name="theme === 'dark' ? 'sun' : 'moon'"
        />
      </button>
    </div>
  </header>

  <!-- `clip`, not `hidden`: the hero glow can't widen the page on phones, and nothing becomes a scroll container. -->
  <div class="overflow-x-clip">
    <div class="mx-auto max-w-5xl px-4">
      <NuxtPage />

      <footer class="border-t border-line pb-12 pt-6 text-center text-sm text-dim">
        Sizes are the uncompressed CSS of this build, listed by the playground in <code>css-stats.json</code>.
        Read the <a href="https://github.com/AndrewBogdanovTSS/nuxt-css-splitter#readme">README</a> for every option.
      </footer>
    </div>
  </div>
</template>
