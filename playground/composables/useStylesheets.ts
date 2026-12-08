import type { CssFile } from '../build/css-stats'

/** Every CSS file of the build, from `css-stats.json` (production builds only). */
const files = ref<CssFile[]>([])
/** Names of the same-origin stylesheets linked in `<head>` right now. */
const linked = ref<string[]>([])
const width = ref(0)
let started = false

function readLinks() {
  linked.value = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"]'))
    .map(link => new URL(link.href))
    .filter(url => url.origin === location.origin)
    .map(url => url.pathname.split('/').pop()!)
}

/** Starts watching the stylesheets of the page. Called once, from `app.vue`. */
export async function watchStylesheets() {
  if (started)
    return
  started = true

  readLinks()
  new MutationObserver(readLinks).observe(document.head, { childList: true })
  width.value = window.innerWidth
  window.addEventListener('resize', () => (width.value = window.innerWidth))

  // The stats sit next to the CSS assets, wherever `baseURL` / `cdnURL` put them.
  const entry = document.querySelector<HTMLLinkElement>('link[rel~="stylesheet"][href*="/entry."]')
  if (entry)
    files.value = await fetch(new URL('css-stats.json', entry.href)).then(res => res.json()).catch(() => [])
}

export function useStylesheets() {
  const isLoaded = (file: string) => linked.value.includes(file)
  const sum = (list: CssFile[]) => list.reduce((total, file) => total + file.size, 0)
  /** The app CSS: the entry and its parts, loaded or not. */
  const app = computed(() => files.value.filter(file => file.kind !== 'async'))

  return {
    files,
    width,
    isLoaded,
    ready: computed(() => files.value.length > 0),
    media: computed(() => files.value.filter(file => file.kind === 'media')),
    layers: computed(() => files.value.filter(file => file.kind === 'layer')),
    async: computed(() => files.value.filter(file => file.kind === 'async' && isLoaded(file.file))),
    total: computed(() => sum(app.value)),
    downloaded: computed(() => sum(app.value.filter(file => isLoaded(file.file)))),
  }
}

export function formatSize(bytes: number): string {
  return `${(bytes / 1000).toFixed(1)} kB`
}
