import type { Hono } from 'hono'
import type { AppEnv, ExecutionContextLike } from './app-env.js'
import type { Token } from './token.js'

/**
 * Per-request context handed to services that need request state (bindings,
 * headers, the current user). One instance is created per HTTP request and
 * memoizes every factory it resolves, so a service is never built twice in the
 * same request.
 */
export interface RequestContext {
  /** Raw runtime bindings, for example the D1 binding. */
  readonly env: Record<string, unknown>
  readonly request: Request
  readonly executionCtx: ExecutionContextLike
  get<T>(token: Token<T>): T
}

export type ServiceFactory<T> = (scope: RequestContext) => T

/**
 * Context available while a plugin is set up. Setup runs once per isolate, not
 * per request. Async setup is deliberately unsupported: Worker startup is
 * synchronous and top-level await in the entry module would add cold start.
 */
export interface SetupContext {
  /** The Hono application. Plugins may mount routes and middleware. */
  readonly app: Hono<AppEnv>
  /** Register a value that never changes after startup. */
  provide<T>(token: Token<T>, value: T): void
  /** Register a service built lazily, once per request. */
  provideFactory<T>(token: Token<T>, factory: ServiceFactory<T>): void
  /** Read a startup service. Throws if the token is request scoped. */
  getStatic<T>(token: Token<T>): T
  /** Register cleanup, mostly useful in tests. Runs in reverse order. */
  onDispose(dispose: () => void | Promise<void>): void
}

export interface PluginDefinition {
  /** Unique name, used in composition errors and `describe()`. */
  readonly name: string
  /** Service tokens this plugin reads. Missing tokens fail composition. */
  readonly requires?: readonly Token<unknown>[]
  /** Service tokens this plugin registers through `provide`/`provideFactory`. */
  readonly provides?: readonly Token<unknown>[]
  /** Runs once at startup, in dependency order. */
  readonly setup?: (ctx: SetupContext) => void
  readonly dispose?: () => void | Promise<void>
}

export function definePlugin(definition: PluginDefinition): PluginDefinition {
  if (definition.name.trim() === '') throw new Error('definePlugin() requires a name')
  return definition
}
