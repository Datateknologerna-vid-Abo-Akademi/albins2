import { createApp, type AlbinsAdminApp, type PluginDefinition } from '@albins/admin-kernel'
import { dataResponse, methodNotAllowedResponse, notFoundResponse, toErrorResponse } from './http.js'
import { noStoreMiddleware, securityHeadersMiddleware } from './middleware.js'

export interface WorkerAppOptions {
  plugins: readonly PluginDefinition[]
}

/**
 * Composes the API worker entry.
 *
 * The admin SPA is served by Workers Static Assets (see the app's
 * `wrangler.jsonc` and `_headers`/`_redirects`), so the worker never renders
 * HTML: it only answers `/api/*` plus a JSON fallback. That keeps the shell out
 * of the Worker invocation path completely.
 *
 * Composition runs once per isolate, never per request.
 */
export function createWorkerApp(options: WorkerAppOptions): AlbinsAdminApp {
  const app = createApp<Record<string, unknown>>({ plugins: options.plugins })
  const hono = app.hono

  hono.use('*', securityHeadersMiddleware)
  hono.use('/api/*', noStoreMiddleware)

  hono.get('/api/health', () => dataResponse({ ok: true, name: 'albins-admin' }))
  hono.all('/api/health', () => methodNotAllowedResponse(['GET']))

  hono.notFound((c) => {
    if (new URL(c.req.url).pathname.startsWith('/api/')) return notFoundResponse()
    return new Response('Not found', { status: 404 })
  })

  hono.onError((error) => toErrorResponse(error))

  return app
}
