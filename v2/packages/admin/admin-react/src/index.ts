/**
 * @albins/admin-react: the default, replaceable admin renderer for Albins.
 *
 * This package consumes only `@albins/admin-contracts` and the JSON admin API. It
 * does not import worker code and never reads the session cookie. A different
 * renderer can replace it by consuming the same meta and resource endpoints.
 *
 * The host app owns the route tree; this module exports the shell, pages via
 * the `./pages/*` subpath, the typed API client, query hooks and UI states.
 */

export { AdminProvider } from './provider'
export type { AdminProviderProps } from './provider'

export { createAdminApi, ApiError, normalizeFieldErrors } from './api/client'
export type { AdminApi, AdminApiOptions, FetchLike, FieldErrorMap } from './api/client'
export { DEFAULT_PAGE_SIZE, normalizeListQuery, queryKeys } from './api/keys'

export {
  detailQueryOptions,
  listQueryOptions,
  metaQueryOptions,
  optionListQueryOptions,
  sessionQueryOptions,
  useCreateResourceMutation,
  useDeleteResourceMutation,
  useLoginMutation,
  useLogoutMutation,
  useMetaQuery,
  useResourceActionMutation,
  useResourceDetailQuery,
  useResourceListQuery,
  useResourceOptionsQuery,
  useSessionQuery,
  useSetupMutation,
  useUpdateResourceMutation,
} from './hooks'

export { AdminAppShell } from './components/shell/layout'
export type { AdminAppShellProps } from './components/shell/layout'
export { Brand } from './components/shell/sidebar'
export { ThemeToggle } from './components/shell/theme-toggle'
export { FullPageError, FullPageLoading, PageLoading, PageSkeleton } from './components/shell/page-loading'
export type { FullPageErrorProps } from './components/shell/page-loading'

export { useAdminNavigate, usePathname, AdminLink, isResourcePathActive } from './components/ui/admin-link'
export type { AdminLinkProps } from './components/ui/admin-link'
export { Breadcrumbs } from './components/ui/breadcrumbs'
export type { BreadcrumbItem } from './components/ui/breadcrumbs'
export { EmptyState } from './components/ui/empty-state'
export type { EmptyStateProps } from './components/ui/empty-state'
export { PageHeader } from './components/ui/page-header'
export type { PageHeaderProps } from './components/ui/page-header'
export { Notice } from './components/ui/notice'
export type { NoticeProps, NoticeVariant } from './components/ui/notice'
export { Button, buttonVariants } from './components/ui/button'
export {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './components/ui/dialog'
export {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './components/ui/dropdown-menu'
export { FormField } from './components/ui/form-field'
export type { FormFieldProps } from './components/ui/form-field'
export {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './components/ui/select'
export type { ButtonProps } from './components/ui/button'
export { Input } from './components/ui/input'
export { Textarea } from './components/ui/textarea'
export { Label } from './components/ui/label'
export { Checkbox } from './components/ui/checkbox'
export { Switch } from './components/ui/switch'
export { Badge } from './components/ui/badge'
export { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from './components/ui/card'
export { Skeleton } from './components/ui/skeleton'
export { ConfirmDialog } from './components/ui/confirm-dialog'
export { useToast } from './components/ui/toast'
export type { ToastInput, ToastVariant } from './components/ui/toast'
export { Combobox } from './components/ui/combobox'
export type { ComboboxOption, ComboboxProps } from './components/ui/combobox'

export { AdminLocaleContext, LOCALE_STORAGE_KEY, useAdminLocale, useDirtyFormRegistration } from './locale-context'
export type { AdminLocaleRuntime } from './locale-context'
export { getFieldWidget, registerFieldWidget } from './widgets'
export type { FieldWidgetComponent, FieldWidgetProps } from './widgets'
export { useTheme } from './theme'
export type { ThemeController } from './theme'
export { errorMessage, fieldErrorsOf, hasErrorCode, isValidationError } from './lib/errors'
export { formatFieldValue, formatDate, formatDateTime, formatCount, NOT_SET } from './lib/format'
export { getRowId, getRowTitle } from './lib/rows'
export { hasAnyPermission, hasPermission } from './lib/permissions'
export { buildPayload, fromFormValue, initialFormValues, isFormDirty, toFormValue, validateRequired } from './lib/field-values'
export type { FieldConversion, FieldErrorState, FormValue, FormValues } from './lib/field-values'
export { cn } from './lib/cn'
export { useDebouncedValue } from './lib/use-debounced-value'
export { ResourceAccessDenied, ResourceMissing } from './components/resources/resource-states'
