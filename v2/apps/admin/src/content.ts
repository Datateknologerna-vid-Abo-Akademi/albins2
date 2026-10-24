import { adminRegistryToken, databaseToken } from '@albins/admin-core'
import { definePlugin, type PluginDefinition } from '@albins/admin-kernel'
import { createCategoriesResource } from './resources/categories.js'
import { createSongsResource } from './resources/songs.js'

/**
 * Registers the Albins content resources into the admin registry.
 *
 * A plugin rather than inline registration so the admin app composes exactly
 * the plugins it needs, and the resource definitions stay in their own files.
 */
export function content(): PluginDefinition {
  return definePlugin({
    name: 'content',
    requires: [databaseToken, adminRegistryToken],
    setup(ctx) {
      const registry = ctx.getStatic(adminRegistryToken)
      registry.register(createSongsResource())
      registry.register(createCategoriesResource())
    },
  })
}
