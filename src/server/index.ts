import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { AppEnv } from './env'
import { adminApi } from './routes/admin'
import { publicApi } from './routes/public'

const app = new Hono<AppEnv>()
app.use('*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store')
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('X-Robots-Tag', 'noindex, nofollow')
  await next()
})
app.notFound((c) => c.json({ error: 'API route not found.' }, 404))
app.onError((error, c) => {
  if (error instanceof HTTPException && error.status < 500) {
    return c.json({ error: 'Invalid API request.' }, error.status)
  }
  // Database error messages can include bound lyrics or editor input.
  console.error(JSON.stringify({ event: 'api_error', method: c.req.method, error: error.name }))
  return c.json({ error: 'The service could not complete this request.' }, 500)
})
// The editor API lives under /admin/api so a single Access application on
// /admin covers both the SPA and its JSON API. Two apps would mean two
// separate Access sessions, and a fetch cannot complete a login redirect.
const routes = app.route('/api', publicApi).route('/admin/api', adminApi)
export type AppType = typeof routes
export default routes
