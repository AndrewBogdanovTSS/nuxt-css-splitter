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
  theme: {
    // The tokens of `assets/theme.css`, so the light / dark theme switches every utility.
    colors: {
      'base': 'var(--bg)',
      'muted': 'var(--bg-muted)',
      'elevated': 'var(--bg-elevated)',
      'accented': 'var(--bg-accented)',
      'line': 'var(--border)',
      'fg': 'var(--text)',
      'strong': 'var(--text-highlighted)',
      'dim': 'var(--text-muted)',
      'primary': 'var(--primary)',
      'on-primary': 'var(--on-primary)',
    },
    font: {
      heading: 'var(--font-heading)',
      sans: 'var(--font-sans)',
      mono: 'var(--font-mono)',
    },
  },
  shortcuts: {
    'section-card': 'p-6 bg-base border border-line rounded-lg',
    'section-title': 'mb-1 text-xl',
    'section-text': 'max-w-[65ch] mb-5 text-dim',
    'btn': 'inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-strong bg-elevated border border-line rounded-md cursor-pointer transition-colors hover:bg-accented hover:no-underline',
    'btn-primary': 'btn text-on-primary bg-primary border-primary hover:bg-primary/85',
    'badge': 'inline-block px-2 rounded text-xs font-medium whitespace-nowrap text-primary bg-primary/12',
    'badge-off': 'inline-block px-2 rounded text-xs font-medium whitespace-nowrap text-dim bg-accented',
  },
  safelist: variants.flatMap(variant => utilities.map(utility => `${variant}${utility}`)),
})
