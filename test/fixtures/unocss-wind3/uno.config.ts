import { defineConfig, presetWind3 } from 'unocss'

// The default UnoCSS output (no `outputToCssLayers`): only media queries are split.
export default defineConfig({
  presets: [presetWind3()],
  shortcuts: {
    card: 'p-2 rounded md:p-8',
  },
})
