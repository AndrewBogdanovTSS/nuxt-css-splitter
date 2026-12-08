import { defineConfig, presetWind4 } from 'unocss'

/*
 * The safelist stands in for a big app: UnoCSS generates these utilities although no page uses
 * them, so the bundle holds a realistic amount of responsive CSS. Every breakpoint variant
 * (`md:`, `lg:`…) ends up in its own `@media` block, which nuxt-css-splitter moves to its own
 * file: a phone never downloads the `lg:` / `xl:` / `2xl:` files.
 */
const variants = ['', 'sm:', 'md:', 'lg:', 'xl:', '2xl:']
const steps = [0, 1, 2, 4, 6, 8, 12]
const colors = ['slate', 'red', 'amber', 'emerald', 'sky']
const shades = [100, 300, 500, 700]

const utilities = [
  ...['p', 'px', 'py', 'm', 'mx', 'gap'].flatMap(prefix => steps.map(step => `${prefix}-${step}`)),
  ...colors.flatMap(color => shades.flatMap(shade => [`bg-${color}-${shade}`, `text-${color}-${shade}`])),
  ...['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl'].map(size => `text-${size}`),
  ...Array.from({ length: 6 }, (_, i) => `grid-cols-${i + 1}`),
  'block', 'hidden', 'flex', 'grid', 'flex-row', 'flex-col', 'rounded', 'rounded-lg', 'rounded-xl',
]

export default defineConfig({
  presets: [presetWind4()],
  // `@layer properties, theme, base, shortcuts, default`: the stable layers get their own file.
  outputToCssLayers: true,
  shortcuts: {
    'card': 'bg-white border border-slate-200 rounded-lg p-3 mb-4 md:p-6',
    'card-title': 'text-lg font-semibold mb-2 md:text-xl',
    'badge': 'inline-block rounded px-2 py-0.5 text-xs font-mono',
  },
  safelist: variants.flatMap(variant => utilities.map(utility => `${variant}${utility}`)),
})
