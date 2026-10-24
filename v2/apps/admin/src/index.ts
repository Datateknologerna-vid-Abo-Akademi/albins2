import { admin, createWorkerApp } from '@albins/admin-core'
import { auth } from '@albins/admin-auth'
import { database } from '@albins/admin-db-drizzle'
import { content } from './content.js'

/**
 * Albins admin Worker.
 *
 * The admin SPA is served at the root of this hostname by Workers Static
 * Assets; only `/api/*` runs the Worker. The public API lives in its own
 * Worker and shares the `albins-v2` D1 database.
 */
const app = createWorkerApp({
  plugins: [
    database({ binding: 'DB' }),
    auth({ cookieName: 'albins_admin_session' }),
    admin({ basePath: '/' }),
    content(),
  ],
})

export default {
  fetch: app.fetch,
}
