import { defineNitroPlugin } from 'nitropack/runtime'
import { loaderCode, manifest } from '#nuxt-css-splitter'

import { transformHead } from './inject'

export default defineNitroPlugin((nitroApp) => {
  if (Object.keys(manifest).length === 0)
    return

  nitroApp.hooks.hook('render:html', (html) => {
    html.head = transformHead(html.head, { manifest, loaderCode })
  })
})
