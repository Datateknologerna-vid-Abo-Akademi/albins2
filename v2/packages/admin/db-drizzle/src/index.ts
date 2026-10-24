import { definePlugin, type PluginDefinition } from '@albins/admin-kernel'
import { databaseToken, type Database } from '@albins/admin-core'
import { drizzle } from 'drizzle-orm/d1'

/**
 * @albins/admin-db-drizzle: Drizzle ORM on Cloudflare D1.
 *
 * The D1 binding type stays local to this package; @albins/admin-core only knows the
 * `Database` service contract.
 */

export interface DatabasePluginOptions {
  /** Name of the D1 binding on the Worker env. Defaults to `DB`. */
  binding?: string
}

/** Wraps a D1 binding in a Drizzle client. One client per request. */
export function createDb(binding: D1Database): Database {
  return drizzle(binding) as unknown as Database
}

/**
 * Provides the request-scoped `database` service. The client is built lazily on
 * first use inside a request and memoized by the kernel for that request.
 */
export function database(options: DatabasePluginOptions = {}): PluginDefinition {
  const bindingName = options.binding ?? 'DB'
  return definePlugin({
    name: 'database',
    provides: [databaseToken],
    setup(ctx) {
      ctx.provideFactory(databaseToken, (scope) => {
        const binding = scope.env[bindingName]
        if (!binding) {
          throw new Error(
            `D1 binding "${bindingName}" is not available on env; check wrangler.jsonc`,
          )
        }
        return createDb(binding as D1Database)
      })
    },
  })
}
