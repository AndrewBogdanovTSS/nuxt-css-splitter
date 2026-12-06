import { defineConfig, presetWind4 } from 'unocss'

export default defineConfig({
  presets: [presetWind4()],
  outputToCssLayers: true,
  shortcuts: {
    card: 'p-2 rounded md:p-8',
  },
})
