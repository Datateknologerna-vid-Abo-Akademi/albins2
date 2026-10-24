import { definePlugin, type PluginDefinition } from '@albins/admin-kernel'
import type { LocaleMeta } from '@albins/admin-contracts'
import {
  adminAuthMiddleware,
  csrfMiddleware,
  localeMiddleware,
  noStoreMiddleware,
  securityHeadersMiddleware,
} from './middleware.js'
import { adminRegistryToken, createAdminRegistry, normalizeBasePath } from './registry.js'
import { installAdminRoutes } from './router.js'
import { databaseToken } from './tokens.js'

export interface AdminOptions {
  /** SPA mount path. Defaults to `/admin`. */
  basePath?: string
  /** Content locales the admin can edit. Defaults to English only. */
  locales?: LocaleMeta[]
  /** Default content locale. Defaults to the first configured locale. */
  defaultLocale?: string
}

const adminBasePaths = new WeakMap<PluginDefinition, string>()

/**
 * The admin plugin owns the resource registry and mounts the generated JSON API
 * at `/api/admin`. It deliberately does not declare `identityToken` as a
 * requirement: the auth plugin registers its own resources into this registry,
 * so declaring the dependency both ways would be a composition cycle. The
 * identity service is resolved per request, after all plugins have started.
 */
export function admin(options: AdminOptions = {}): PluginDefinition {
  const basePath = normalizeBasePath(options.basePath ?? '/admin')
  const registry = createAdminRegistry({
    basePath,
    ...(options.locales !== undefined ? { locales: options.locales } : {}),
    ...(options.defaultLocale !== undefined ? { defaultLocale: options.defaultLocale } : {}),
  })
  const plugin = definePlugin({
    name: 'admin',
    requires: [databaseToken],
    provides: [adminRegistryToken],
    setup(ctx) {
      ctx.provide(adminRegistryToken, registry)
      // Installed before any route, including routes mounted by plugins that
      // run later (auth, feature modules). Hono only wraps handlers registered
      // after a middleware, so global middleware must go first.
      ctx.app.use('*', securityHeadersMiddleware)
      ctx.app.use('/api/*', noStoreMiddleware)
      ctx.app.use('/api/*', csrfMiddleware)
      ctx.app.use('/api/admin/*', localeMiddleware(registry))
      ctx.app.use('/api/admin/*', adminAuthMiddleware)
      installAdminRoutes(ctx.app, registry)
    },
  })
  adminBasePaths.set(plugin, basePath)
  return plugin
}

/** The SPA mount path declared by an `admin()` plugin, if it is present. */
export function adminBasePathOf(plugin: PluginDefinition): string | undefined {
  return adminBasePaths.get(plugin)
}

export function adminBasePathFor(plugins: readonly PluginDefinition[]): string {
  for (const plugin of plugins) {
    const basePath = adminBasePaths.get(plugin)
    if (basePath !== undefined) return basePath
  }
  return '/admin'
}
