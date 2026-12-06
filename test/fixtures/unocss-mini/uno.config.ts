import { defineConfig, presetMini } from 'unocss'

// preset-mini output in CSS cascade layers (`uno-preflights`, `uno-shortcuts`, `uno-default`).
export default defineConfig({
  presets: [presetMini()],
  outputToCssLayers: {
    cssLayerName: layer => `uno-${layer}`,
  },
  shortcuts: {
    card: 'p-2 rounded md:p-8',
  },
})
