import { token, type RequestContext } from '@albins/admin-kernel'
import type { Database } from '@albins/admin-core'
import type { UserRow } from './schema.js'

/**
 * The public shape of a user in lifecycle events. Password hashes and other
 * credential material never leave the auth package through this contract.
 */
export interface UserSnapshot {
  id: string
  email: string
  name: string | null
  isActive: boolean
  isSuperuser: boolean
}

export type UserLifecycleEventType = 'created' | 'updated' | 'deleted'

/**
 * Emitted after a user row has changed. A members module can subscribe to keep
 * a profile, membership record or external directory in sync without owning the
 * auth table.
 *
 * Handlers run in subscription order after the user write. They are not
 * transactional: a handler that throws fails the request, so handlers should be
 * idempotent and tolerate a retry.
 */
export interface UserLifecycleEvent {
  type: UserLifecycleEventType
  user: UserSnapshot
  /** Set for `updated`; the snapshot before the change. */
  previous?: UserSnapshot
  db: Database
  scope: RequestContext
}

export type UserLifecycleHandler = (event: UserLifecycleEvent) => void | Promise<void>

export interface UserLifecycleService {
  /** Registers a handler and returns an unsubscribe function. */
  subscribe(handler: UserLifecycleHandler): () => void
  emit(event: UserLifecycleEvent): Promise<void>
}

/** Provided by @albins/admin-auth; consumed by members and directory extensions. */
export const userLifecycleToken = token<UserLifecycleService>('auth.user-lifecycle')

export function createUserLifecycleService(): UserLifecycleService {
  const handlers = new Set<UserLifecycleHandler>()
  return {
    subscribe(handler) {
      handlers.add(handler)
      return () => {
        handlers.delete(handler)
      }
    },
    async emit(event) {
      for (const handler of [...handlers]) {
        await handler(event)
      }
    },
  }
}

/** Builds the credential-free snapshot used by lifecycle events. */
export function userSnapshot(row: UserRow | Record<string, unknown>): UserSnapshot {
  return {
    id: String(row.id),
    email: String(row.email),
    name: row.name === null || row.name === undefined ? null : String(row.name),
    isActive: Boolean(row.isActive),
    isSuperuser: Boolean(row.isSuperuser),
  }
}
