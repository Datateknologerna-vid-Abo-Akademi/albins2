/**
 * @albins/admin-core: framework service contracts, the admin resource registry and
 * the generic admin JSON API.
 */
export { admin, adminBasePathFor, adminBasePathOf } from './admin-plugin.js'
export type { AdminOptions } from './admin-plugin.js'
export {
  getRequestIdentity,
  getRequestLocale,
  localeOf,
  requireRequestIdentity,
  requireRequestLocale,
  scopeOf,
  setRequestIdentity,
  setRequestLocale,
} from './context.js'
export {
  fieldMetas,
  humanizeField,
  inferFields,
  isSensitiveField,
  primaryKeyField,
  tableColumns,
} from './field-meta.js'
export type { FieldOverride, FieldOptionsSource, InferredField } from './field-meta.js'
export {
  applyBaseHeaders,
  baseHeaders,
  dataResponse,
  errorResponse,
  htmlResponse,
  jsonResponse,
  methodNotAllowedResponse,
  notFoundResponse,
  PUBLIC_CACHE_CONTROL,
  publicDataResponse,
  redirectResponse,
  respondData,
  SHELL_CSP,
  toErrorResponse,
  validationFailure,
} from './http.js'
export {
  adminAuthMiddleware,
  csrfMiddleware,
  localeMiddleware,
  noStoreMiddleware,
  resolveRequestLocale,
  securityHeadersMiddleware,
} from './middleware.js'
export {
  AdminRegistry,
  adminRegistryToken,
  buildResourceMeta,
  createAdminRegistry,
  normalizeBasePath,
  permissionLabel,
} from './registry.js'
export { defineResource, resourceColumn } from './resource.js'
export type {
  ActionContext,
  ActionHandler,
  ResourceContext,
  ResourceDefinition,
  ResourceDefinitionInput,
  ResourceHooks,
  ResourceListConfig,
  Row,
} from './resource.js'
export { installAdminRoutes } from './router.js'
export { defaultSerializeMany, defaultSerializeRow, toJsonValue } from './serialize.js'
export { databaseToken, identityToken, permissionsToken } from './tokens.js'
export type { Database, Identity, IdentityService, PermissionService } from './tokens.js'
export {
  isJsonRecord,
  parseId,
  parseResourceFields,
  withCreateDefaults,
  withUpdateDefaults,
} from './validation.js'
export type { ParseOptions } from './validation.js'
export { createWorkerApp } from './worker.js'
export type { WorkerAppOptions } from './worker.js'
