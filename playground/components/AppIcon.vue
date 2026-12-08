<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <template v-if="name === 'logo'">
      <rect
        x="3"
        y="3"
        width="8"
        height="18"
        rx="2"
      />
      <rect
        x="13"
        y="3"
        width="8"
        height="8"
        rx="2"
      />
      <rect
        x="13"
        y="13"
        width="8"
        height="8"
        rx="2"
        stroke-dasharray="3 2"
      />
    </template>
    <template v-else-if="name === 'sun'">
      <circle
        cx="12"
        cy="12"
        r="4"
      />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </template>
    <path
      v-else-if="name === 'moon'"
      d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"
    />
    <template v-else-if="name === 'copy'">
      <rect
        x="9"
        y="9"
        width="12"
        height="12"
        rx="2"
      />
      <path d="M5 15V5a2 2 0 0 1 2-2h10" />
    </template>
    <path
      v-else-if="name === 'check'"
      d="M5 12l5 5 9-10"
    />
    <path
      v-else-if="name === 'arrow'"
      d="M5 12h14M13 6l6 6-6 6"
    />
    <path
      v-else-if="name === 'back'"
      d="M19 12H5M11 6l-6 6 6 6"
    />
    <path
      v-else-if="name === 'print'"
      d="M6 9V3h12v6M6 18H4v-7h16v7h-2M8 14h8v7H8z"
    />
  </svg>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  name: 'logo' | 'sun' | 'moon' | 'copy' | 'check' | 'arrow' | 'back' | 'print'
  size?: number | string
}>(), { size: '1em' })
</script>
