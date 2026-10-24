/**
 * @albins/admin-auth: credentials authentication, cookie sessions, RBAC and the
 * generated users/roles admin resources.
 */
export {
  auth,
  bootstrapFirstAdmin,
  EDITOR_PERMISSIONS,
  seedDemo,
  seedDemoUser,
  seedEditorRole,
} from './plugin.js'
export type {
  AuthAdminOptions,
  AuthOptions,
  BootstrapAdminOptions,
  DemoSeedOptions,
  DemoUserSeedOptions,
  EditorRoleSeedOptions,
  SeedResult,
} from './plugin.js'
export {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  passwordPolicyErrors,
  PBKDF2_ITERATIONS,
  verifyPassword,
} from './password.js'
export { effectivePermissions, matchesPermission, permissionService } from './permissions.js'
export {
  createUserLifecycleService,
  userLifecycleToken,
  userSnapshot,
} from './lifecycle.js'
export type {
  UserLifecycleEvent,
  UserLifecycleEventType,
  UserLifecycleHandler,
  UserLifecycleService,
  UserSnapshot,
} from './lifecycle.js'
export { createAuthResources, createRolesResource, createUsersResource } from './resources.js'
export type { UsersResourceOptions } from './resources.js'
export {
  loginAttempts,
  rolePermissions,
  roles,
  sessions,
  userRoles,
  users,
} from './schema.js'
export type {
  LoginAttemptRow,
  NewUserRow,
  RolePermissionRow,
  RoleRow,
  SessionRow,
  UserRoleRow,
  UserRow,
} from './schema.js'
export {
  buildSessionUser,
  clearSessionCookie,
  createSession,
  DEFAULT_COOKIE_NAME,
  deleteSessionByToken,
  hashSessionToken,
  isSecureRequest,
  randomSessionToken,
  readCookie,
  readSessionToken,
  resolveSession,
  SESSION_TTL_SECONDS,
  setSessionCookie,
  usersExist,
} from './sessions.js'
export type { ResolvedSession, SessionCookieOptions, SessionDevice } from './sessions.js'
