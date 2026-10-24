import type { RequestContext } from './plugin.js'

/**
 * The subset of the Cloudflare Workers ExecutionContext the kernel relies on.
 * Kept structural so the kernel itself has no dependency on Workers types.
 */
export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void
  passThroughOnException(): void
}

export interface AppEnv<B extends Record<string, unknown> = Record<string, unknown>> {
  Bindings: B
  Variables: {
    scope: RequestContext
  }
}
