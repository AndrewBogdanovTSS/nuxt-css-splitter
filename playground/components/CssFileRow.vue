<template>
  <li class="flex flex-wrap items-center gap-2 rounded-md bg-muted px-4 py-2.5">
    <code class="break-all">{{ file.file }}</code>
    <span class="text-xs text-dim">{{ formatSize(file.size) }}</span>
    <span class="ml-auto flex flex-wrap gap-2">
      <slot />
      <span :class="isLoaded(file.file) ? 'badge' : 'badge-off'">
        {{ isLoaded(file.file) ? 'downloaded' : 'not downloaded' }}
      </span>
    </span>
  </li>
</template>

<script setup lang="ts">
import type { CssFile } from '../build/css-stats'

defineProps<{ file: CssFile }>()

const { isLoaded } = useStylesheets()
</script>
