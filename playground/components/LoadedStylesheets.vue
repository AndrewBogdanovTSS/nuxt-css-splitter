<template>
  <div class="card">
    <h2 class="card-title">
      Loaded stylesheets
    </h2>
    <p class="mb-2 text-slate-500">
      Resize the window, open the print preview or go to the lazy page: split files appear when they are needed.
    </p>
    <p
      id="css-total"
      class="mb-2"
    >
      CSS downloaded: <strong>{{ formatSize(loaded) }}</strong> (uncompressed). Compare a phone and a wide screen.
    </p>
    <ul class="text-xs font-mono">
      <li
        v-for="file in files"
        :key="file.href"
        class="mb-1 break-all"
      >
        <span
          class="badge mr-1"
          :class="KINDS[file.kind].class"
        >{{ KINDS[file.kind].label }}</span>
        {{ file.name }}<span
          v-if="file.size"
          class="text-slate-500"
        > {{ formatSize(file.size) }}</span><span
          v-if="file.media"
          class="text-slate-500"
        > (media: {{ file.media }})</span>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
type Kind = 'entry' | 'part' | 'async'

interface LoadedFile { href: string, name: string, media: string, kind: Kind, size: number }

const KINDS: Record<Kind, { label: string, class: string }> = {
  entry: { label: 'app CSS', class: 'bg-slate-200' },
  part: { label: 'split part', class: 'bg-emerald-100' },
  async: { label: 'async chunk, not split', class: 'bg-amber-100' },
}

const files = ref<LoadedFile[]>([])
const loaded = computed(() => files.value.reduce((sum, file) => sum + file.size, 0))

function formatSize(bytes: number): string {
  return `${(bytes / 1000).toFixed(1)} kB`
}

function sizeOf(href: string): number {
  const entry = performance.getEntriesByName(href).at(-1) as PerformanceResourceTiming | undefined
  return entry?.decodedBodySize ?? 0
}

function read() {
  files.value = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"]')).map((link) => {
    const name = new URL(link.href).pathname.split('/').pop()!
    return {
      href: link.href,
      name,
      media: link.media,
      // Parts are inserted by the module, the app CSS is Nuxt's `entry.*.css`, the rest is loaded with a page.
      kind: link.hasAttribute('data-css-splitter') ? 'part' : name.startsWith('entry.') ? 'entry' : 'async',
      size: sizeOf(link.href),
    }
  })
}

let observer: MutationObserver | undefined
let resources: PerformanceObserver | undefined

onMounted(() => {
  read()
  observer = new MutationObserver(read)
  observer.observe(document.head, { childList: true })
  resources = new PerformanceObserver(read)
  resources.observe({ type: 'resource', buffered: true })
})

onBeforeUnmount(() => {
  observer?.disconnect()
  resources?.disconnect()
})
</script>
