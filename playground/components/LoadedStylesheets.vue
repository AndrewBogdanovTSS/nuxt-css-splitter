<template>
  <div class="card">
    <h2 class="card__title">
      Loaded stylesheets
    </h2>
    <p class="u-muted">
      Resize the window or open the print preview: split files appear when they are needed.
    </p>
    <ul class="files">
      <li
        v-for="file in files"
        :key="file.href"
      >
        {{ file.href }}<span
          v-if="file.media"
          class="u-muted"
        > (media: {{ file.media }})</span><span
          v-if="file.split"
          class="u-muted"
        > [split]</span>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
interface LoadedFile { href: string, media: string, split: boolean }

const files = ref<LoadedFile[]>([])

function read() {
  files.value = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"]')).map(link => ({
    href: new URL(link.href).pathname,
    media: link.media,
    split: link.hasAttribute('data-css-splitter'),
  }))
}

let observer: MutationObserver | undefined

onMounted(() => {
  read()
  observer = new MutationObserver(read)
  observer.observe(document.head, { childList: true })
})

onBeforeUnmount(() => observer?.disconnect())
</script>
