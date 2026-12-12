import type { Context } from 'hono'
import type { AppEnv } from '../env'

type CacheLike = { match: (request: Request) => Promise<Response | undefined>, put: (request: Request, response: Response) => Promise<void> }

function coloCache(): CacheLike | undefined {
  try {
    const runtime = globalThis as unknown as { caches?: { default?: CacheLike } }
    return runtime.caches?.default
  } catch {
    return undefined
  }
}

/**
 * Serves a JSON body from the colo cache. The cache key must change whenever
 * the body does, which is why callers include the songbook revision in it.
 * Gated responses keep `private, no-store` for the browser; the cached copy's
 * `max-age` only controls how long the edge keeps it.
 */
export async function cachedJson(c: Context<AppEnv>, key: string, maxAge: number, produce: () => Promise<unknown>): Promise<Response> {
  return cachedResponse(c, key, maxAge, async () => Response.json(await produce()))
}

/** Caches any response body. Gated callers must keep the browser copy private. */
export async function cachedResponse(c: Context<AppEnv>, key: string, maxAge: number, produce: () => Promise<Response>): Promise<Response> {
  const cache = coloCache()
  const request = new Request(new URL(`/__edge-cache/${key}`, c.req.url).toString())
  const headers = (contentType: string | null) => ({
    ...(contentType ? { 'Content-Type': contentType } : {}),
    'Cache-Control': 'private, no-store',
  })

  if (cache) {
    try {
      const hit = await cache.match(request)
      if (hit) return new Response(hit.body, { headers: headers(hit.headers.get('Content-Type')) })
    } catch {
      // A cache failure must never fail the request.
    }
  }

  const produced = await produce()
  const body = await produced.arrayBuffer()
  const contentType = produced.headers.get('Content-Type') ?? 'application/octet-stream'
  const cacheable = new Response(body, { headers: { 'Content-Type': contentType, 'Cache-Control': `public, max-age=${maxAge}` } })
  if (cache) {
    try {
      c.executionCtx.waitUntil(cache.put(request, cacheable.clone()))
    } catch {
      // No execution context (tests, or a direct call): skip caching.
    }
  }
  return new Response(cacheable.body, { headers: headers(contentType) })
}
