import { Hono } from 'hono'
import type { AppEnv, ExecutionContextLike } from './app-env.js'
import { CompositionError } from './errors.js'
import type { PluginDefinition, RequestContext, ServiceFactory, SetupContext } from './plugin.js'
import type { Token } from './token.js'

type AnyToken = Token<unknown>

interface Registration {
  kind: 'value' | 'factory'
  value: unknown
}

export interface AppDescription {
  plugins: string[]
  services: string[]
  routes: string[]
}

export interface AlbinsAdminApp<B extends Record<string, unknown> = Record<string, unknown>> {
  /** The underlying Hono instance, useful for tests and custom middleware. */
  readonly hono: Hono<AppEnv<B>>
  fetch(request: Request, env: B, executionCtx?: ExecutionContextLike): Promise<Response>
  /** Runs plugin disposal hooks in reverse startup order. */
  dispose(): Promise<void>
  describe(): AppDescription
}

export interface CreateAppOptions {
  plugins: readonly PluginDefinition[]
}

const noopExecutionContext: ExecutionContextLike = {
  waitUntil() {},
  passThroughOnException() {},
}

/**
 * Composes plugins into a runnable application.
 *
 * This runs once per isolate (module scope), never per request. It validates
 * the plugin graph, orders plugins by their service dependencies, runs setup,
 * and installs the single middleware that creates the per-request scope.
 *
 * A plugin graph that is missing a provider, declares a duplicate provider or
 * contains a cycle throws a CompositionError listing every problem at once.
 */
export function createApp<B extends Record<string, unknown> = Record<string, unknown>>(
  options: CreateAppOptions,
): AlbinsAdminApp<B> {
  const plugins = [...options.plugins]
  const issues: string[] = []
  const seenNames = new Set<string>()
  for (const plugin of plugins) {
    if (seenNames.has(plugin.name)) issues.push(`duplicate plugin name "${plugin.name}"`)
    seenNames.add(plugin.name)
  }

  const ordered = orderPlugins(plugins, issues)
  const registrations = new Map<AnyToken, Registration>()
  const disposers: Array<() => void | Promise<void>> = []

  const hono = new Hono<AppEnv<B>>()

  hono.use('*', async (c, next) => {
    const cache = new Map<AnyToken, unknown>()
    const executionCtx = readExecutionContext(c)
    const scope: RequestContext = {
      env: c.env as Record<string, unknown>,
      request: c.req.raw,
      executionCtx,
      get<T>(serviceToken: Token<T>): T {
        if (cache.has(serviceToken)) return cache.get(serviceToken) as T
        const registration = registrations.get(serviceToken)
        if (!registration) {
          throw new Error(
            `Service "${serviceToken.name}" was requested at runtime but is not registered. ` +
              'Declare it in the providing plugin and make sure composition ran.',
          )
        }
        const value =
          registration.kind === 'factory'
            ? (registration.value as ServiceFactory<unknown>)(scope)
            : registration.value
        cache.set(serviceToken, value)
        return value as T
      },
    }
    c.set('scope', scope)
    await next()
  })

  const register = (
    plugin: PluginDefinition,
    serviceToken: AnyToken,
    kind: Registration['kind'],
    value: unknown,
  ): void => {
    const existing = registrations.get(serviceToken)
    if (existing) {
      issues.push(
        `service "${serviceToken.name}" is registered twice (second registration from plugin "${plugin.name}")`,
      )
      return
    }
    registrations.set(serviceToken, { kind, value })
  }

  for (const plugin of ordered) {
    if (plugin.dispose) disposers.push(plugin.dispose)
    const setup: SetupContext = {
      app: hono as unknown as Hono<AppEnv>,
      provide<T>(serviceToken: Token<T>, value: T): void {
        register(plugin, serviceToken, 'value', value)
      },
      provideFactory<T>(serviceToken: Token<T>, factory: ServiceFactory<T>): void {
        register(plugin, serviceToken, 'factory', factory)
      },
      getStatic<T>(serviceToken: Token<T>): T {
        const registration = registrations.get(serviceToken)
        if (!registration) {
          throw new Error(
            `Plugin "${plugin.name}" read service "${serviceToken.name}" before it was provided. ` +
              'Check the plugin dependency order.',
          )
        }
        if (registration.kind !== 'value') {
          throw new Error(
            `Plugin "${plugin.name}" read request-scoped service "${serviceToken.name}" at setup time. ` +
              'Request-scoped services are only available inside a request.',
          )
        }
        return registration.value as T
      },
      onDispose(dispose: () => void | Promise<void>): void {
        disposers.push(dispose)
      },
    }
    plugin.setup?.(setup)
  }

  for (const plugin of ordered) {
    for (const provided of plugin.provides ?? []) {
      if (!registrations.has(provided)) {
        issues.push(
          `plugin "${plugin.name}" declares service "${provided.name}" but never provided it`,
        )
      }
    }
  }

  if (issues.length > 0) throw new CompositionError(issues)

  const app: AlbinsAdminApp<B> = {
    hono,
    async fetch(request, env, executionCtx) {
      if (!executionCtx) return hono.fetch(request, env)
      return hono.fetch(request, env, executionCtx as never)
    },
    async dispose() {
      for (const dispose of [...disposers].reverse()) await dispose()
    },
    describe() {
      return {
        plugins: ordered.map((plugin) => plugin.name),
        services: [...registrations.keys()].map((serviceToken) => serviceToken.name),
        routes: hono.routes.map((route) => `${route.method} ${route.path}`),
      }
    },
  }

  return app
}

function readExecutionContext(c: {
  executionCtx: ExecutionContextLike
}): ExecutionContextLike {
  try {
    const ctx = c.executionCtx
    return {
      waitUntil: (promise) => ctx.waitUntil(promise),
      passThroughOnException: () => ctx.passThroughOnException(),
    }
  } catch {
    // Calling the Hono app directly (`app.request(path)`) has no
    // ExecutionContext. Requests through `fetch` always do.
    return noopExecutionContext
  }
}

/**
 * Stable topological order. Plugins with no unmet dependencies keep their
 * original position, which makes startup order predictable for developers.
 */
function orderPlugins(
  plugins: readonly PluginDefinition[],
  issues: string[],
): PluginDefinition[] {
  const providerOf = new Map<AnyToken, PluginDefinition>()
  for (const plugin of plugins) {
    for (const provided of plugin.provides ?? []) {
      const existing = providerOf.get(provided)
      if (existing) {
        issues.push(
          `service "${provided.name}" is provided by both "${existing.name}" and "${plugin.name}"`,
        )
        continue
      }
      providerOf.set(provided, plugin)
    }
  }

  const dependents = new Map<PluginDefinition, Set<PluginDefinition>>()
  const indegree = new Map<PluginDefinition, number>()
  for (const plugin of plugins) {
    dependents.set(plugin, new Set())
    indegree.set(plugin, 0)
  }

  for (const plugin of plugins) {
    for (const required of plugin.requires ?? []) {
      const provider = providerOf.get(required)
      if (!provider) {
        issues.push(
          `plugin "${plugin.name}" requires service "${required.name}" but no plugin provides it`,
        )
        continue
      }
      if (provider === plugin) continue
      const edges = dependents.get(provider)
      if (!edges) continue
      if (edges.has(plugin)) continue
      edges.add(plugin)
      indegree.set(plugin, (indegree.get(plugin) ?? 0) + 1)
    }
  }

  const ordered: PluginDefinition[] = []
  const ready = plugins.filter((plugin) => (indegree.get(plugin) ?? 0) === 0)
  while (ready.length > 0) {
    const next = ready.shift()
    if (!next) break
    ordered.push(next)
    for (const dependent of dependents.get(next) ?? []) {
      const remaining = (indegree.get(dependent) ?? 0) - 1
      indegree.set(dependent, remaining)
      if (remaining === 0) {
        // Insert after the last currently ready plugin to keep input order.
        ready.push(dependent)
      }
    }
  }

  if (ordered.length !== plugins.length) {
    const cyclic = plugins.filter((plugin) => !ordered.includes(plugin))
    issues.push(
      `dependency cycle between plugins: ${cyclic.map((plugin) => plugin.name).join(', ')}`,
    )
    ordered.push(...cyclic)
  }

  return ordered
}
