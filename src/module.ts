import { defineNuxtModule } from '@nuxt/kit'

export interface ModuleOptions {
  /**
   * Enable or disable the module.
   * @default true
   */
  enabled: boolean
}

export default defineNuxtModule<ModuleOptions>({
  meta: {
    name: 'nuxt-css-splitter',
    configKey: 'cssSplitter',
    compatibility: {
      nuxt: '>=4.0.0',
    },
  },
  defaults: {
    enabled: true,
  },
  setup(_options, _nuxt) {},
})
