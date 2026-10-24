import type { FieldMeta, JsonRecord, ResourceAction, ResourceMeta, SessionUser } from '@albins/admin-contracts'
import { useBlocker, useParams } from '@tanstack/react-router'
import { ArrowLeft, Trash } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { ApiError } from '../api/client'
import {
  useCreateResourceMutation,
  useDeleteResourceMutation,
  useMetaQuery,
  useResourceActionMutation,
  useResourceDetailQuery,
  useUpdateResourceMutation,
} from '../hooks'
import { cn } from '../lib/cn'
import { useDirtyFormRegistration } from '../locale-context'
import { errorMessage } from '../lib/errors'
import {
  buildPayload,
  initialFormValues,
  isFormDirty,
  validateRequired,
  type FormValues,
} from '../lib/field-values'
import { formatFieldValue } from '../lib/format'
import { hasPermission } from '../lib/permissions'
import { getRowId, getRowTitle } from '../lib/rows'
import { FieldInput } from '../components/resources/field-input'
import { RelatedRecordsSection } from '../components/resources/related-records'
import { ResourceAccessDenied, ResourceMissing } from '../components/resources/resource-states'
import { useAdminNavigate } from '../components/ui/admin-link'
import { Button } from '../components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '../components/ui/card'
import { ConfirmDialog } from '../components/ui/confirm-dialog'
import { fieldDescribedBy, FormField } from '../components/ui/form-field'
import { Notice } from '../components/ui/notice'
import { PageHeader } from '../components/ui/page-header'
import { Skeleton } from '../components/ui/skeleton'
import { useToast } from '../components/ui/toast'
import type { FormValue } from '../lib/field-values'

interface FormState {
  initial: FormValues
  values: FormValues
}

function FormSkeleton() {
  return (
    <Card>
      <CardHeader>
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-3 w-64" />
      </CardHeader>
      <CardContent>
        <div className="grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 6 }).map((_value, index) => (
            <div key={index} className="flex flex-col gap-2">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-8 w-full" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

function StructuredDataCard({
  fields,
  row,
}: {
  fields: FieldMeta[]
  row: JsonRecord
}) {
  return (
    <Card data-testid="structured-data">
      <CardHeader>
        <CardTitle>Structured data</CardTitle>
        <CardDescription>
          Managed through import and export, not inline. Shown here for reference.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="flex flex-col gap-3 text-[13px]">
          {fields.map((field) => (
            <div key={field.name} className="flex flex-col gap-0.5">
              <dt className="cj-micro">{field.label}</dt>
              <dd className="break-words text-ink">{formatFieldValue(row[field.name], field)}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  )
}

function ReadOnlyCard({ resource, row }: { resource: ResourceMeta; row: JsonRecord }) {
  const fields = resource.fields.filter(
    (field) => (field.readonly === true || field.virtual === true) && field.hidden !== true,
  )
  const idValue = row[resource.idField]

  return (
    <Card>
      <CardHeader>
        <CardTitle>Record</CardTitle>
        <CardDescription>Server managed values, not editable here.</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="flex flex-col gap-3 text-[13px]">
          <div className="flex flex-col gap-0.5">
            <dt className="cj-micro">{resource.idField}</dt>
            <dd className="break-all font-mono text-[11.5px] leading-relaxed text-muted">
              {formatFieldValue(idValue, undefined)}
            </dd>
          </div>
          {fields.map((field) => (
            <div key={field.name} className="flex flex-col gap-0.5">
              <dt className="cj-micro">{field.label}</dt>
              <dd className="break-words text-ink">{formatFieldValue(row[field.name], field)}</dd>
            </div>
          ))}
          {fields.length === 0 ? (
            <p className="text-[12px] text-muted">No other server managed fields are exposed.</p>
          ) : null}
        </dl>
      </CardContent>
    </Card>
  )
}

interface ResourceFormBodyProps {
  resource: ResourceMeta
  user: SessionUser
  id: string | undefined
}

function ResourceFormBody({ resource, user, id }: ResourceFormBodyProps) {
  const isEdit = id !== undefined
  const navigate = useAdminNavigate()
  const toast = useToast()
  const formRef = useRef<HTMLFormElement | null>(null)
  const allowNavigationRef = useRef(false)

  const detailQuery = useResourceDetailQuery(resource.name, id ?? '', isEdit)
  const createMutation = useCreateResourceMutation(resource.name, resource.idField)
  const updateMutation = useUpdateResourceMutation(resource.name, resource.idField)
  const deleteMutation = useDeleteResourceMutation(resource.name)
  const actionMutation = useResourceActionMutation(resource.name, resource.idField)

  const formFields = useMemo(
    () =>
      resource.fields.filter(
        (field) => field.hidden !== true && (isEdit ? field.createOnly !== true : true),
      ),
    [resource, isEdit],
  )
  const editableFields = useMemo(
    // Plain JSON stays out of forms. A widget is an explicit renderer for the
    // value, so widget-backed JSON (for example navigation) stays editable.
    () =>
      formFields.filter(
        (field) =>
          field.readonly !== true &&
          field.virtual !== true &&
          (field.type !== 'json' || field.widget !== undefined),
      ),
    [formFields],
  )
  const structuredFields = useMemo(
    () =>
      formFields.filter(
        (field) =>
          field.type === 'json' &&
          field.readonly !== true &&
          field.virtual !== true &&
          field.widget === undefined,
      ),
    [formFields],
  )
  const validationFields = useMemo(
    () =>
      editableFields.map((field) =>
        isEdit && field.type === 'password' ? { ...field, required: false } : field,
      ),
    [editableFields, isEdit],
  )

  const [formState, setFormState] = useState<FormState | null>(() => {
    if (isEdit) return null
    const initial = initialFormValues(editableFields)
    return { initial, values: initial }
  })
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [pendingAction, setPendingAction] = useState<ResourceAction | null>(null)

  useEffect(() => {
    if (!isEdit || detailQuery.data === undefined || formState !== null) return
    const initial = initialFormValues(editableFields, detailQuery.data)
    setFormState({ initial, values: initial })
  }, [isEdit, detailQuery.data, editableFields, formState])

  const dirty = formState !== null && isFormDirty(formState.initial, formState.values)
  useDirtyFormRegistration(dirty)
  const blocker = useBlocker({
    shouldBlockFn: () => dirty && !allowNavigationRef.current,
    withResolver: true,
    enableBeforeUnload: () => dirty,
  })

  const allowedActions = (resource.actions ?? []).filter((action) =>
    hasPermission(user, action.permission),
  )

  if (!isEdit && resource.can.create === false) {
    return <ResourceAccessDenied resourceLabel={resource.pluralLabel} />
  }
  if (isEdit && resource.can.update === false) {
    return <ResourceAccessDenied resourceLabel={resource.pluralLabel} />
  }

  if (isEdit && detailQuery.isPending) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader
          title={`Edit ${resource.label.toLowerCase()}`}
          breadcrumbs={[
            { label: 'Overview', to: '/' },
            { label: resource.pluralLabel, to: '/r/$resource', params: { resource: resource.name } },
            { label: 'Loading' },
          ]}
        />
        <FormSkeleton />
      </div>
    )
  }

  if (isEdit && detailQuery.isError) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader
          title={`Edit ${resource.label.toLowerCase()}`}
          breadcrumbs={[
            { label: 'Overview', to: '/' },
            { label: resource.pluralLabel, to: '/r/$resource', params: { resource: resource.name } },
            { label: 'Error' },
          ]}
        />
        <Notice variant="error" title="Could not load this record">
          {errorMessage(detailQuery.error)}
        </Notice>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void detailQuery.refetch()}>
            Try again
          </Button>
          <Button variant="ghost" onClick={() => navigate('/r/$resource', { resource: resource.name })}>
            <ArrowLeft aria-hidden="true" className="size-3.5" />
            Back to {resource.pluralLabel.toLowerCase()}
          </Button>
        </div>
      </div>
    )
  }

  if (formState === null) return <FormSkeleton />

  const row = detailQuery.data
  const title = isEdit
    ? getRowTitle(row, resource.titleField, resource.idField)
    : `New ${resource.label.toLowerCase()}`
  const readonlyFields = isEdit
    ? resource.fields.filter(
        (field) => (field.readonly === true || field.virtual === true) && field.hidden !== true,
      )
    : []
  const setValue = (name: string, value: FormValue) => {
    setFormState((current) =>
      current === null ? current : { ...current, values: { ...current.values, [name]: value } },
    )
    setFieldErrors((current) => {
      if (current[name] === undefined) return current
      const next = { ...current }
      delete next[name]
      return next
    })
  }

  const focusFirstInvalid = () => {
    requestAnimationFrame(() => {
      const target = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
      target?.focus()
    })
  }

  const handleApiError = (error: ApiError) => {
    if (error.isValidation) {
      const inline = Object.fromEntries(
        Object.entries(error.fieldErrors).map(([field, messages]) => [field, messages.join(' ')]),
      )
      setFieldErrors(inline)
      setSubmitError(error.message)
      focusFirstInvalid()
      return
    }
    setSubmitError(errorMessage(error))
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (formState === null) return
    const mode = isEdit ? 'edit' : 'create'
    const requiredErrors = validateRequired(validationFields, formState.values)
    const { payload, errors } = buildPayload(editableFields, formState.values, mode)
    const combined = { ...requiredErrors, ...errors }

    if (Object.keys(combined).length > 0) {
      setFieldErrors(combined)
      setSubmitError('Some fields need attention. Fix the highlighted fields and save again.')
      focusFirstInvalid()
      return
    }

    setFieldErrors({})
    setSubmitError(null)

    if (!isEdit) {
      createMutation.mutate(payload, {
        onSuccess: (created) => {
          toast.toast({ title: `${resource.label} created`, variant: 'success' })
          allowNavigationRef.current = true
          const createdId = getRowId(created, resource.idField)
          if (createdId !== null) {
            navigate('/r/$resource/$id', { resource: resource.name, id: createdId })
          } else {
            navigate('/r/$resource', { resource: resource.name })
          }
        },
        onError: handleApiError,
      })
      return
    }

    if (id === undefined) return
    updateMutation.mutate(
      { id, body: payload },
      {
        onSuccess: (updated) => {
          const initial = initialFormValues(editableFields, updated)
          setFormState({ initial, values: initial })
          setFieldErrors({})
          setSubmitError(null)
          toast.toast({ title: 'Changes saved', variant: 'success' })
        },
        onError: handleApiError,
      },
    )
  }

  const confirmDelete = () => {
    if (id === undefined) return
    deleteMutation.mutate(id, {
      onSuccess: () => {
        allowNavigationRef.current = true
        toast.toast({ title: `${resource.label} deleted`, variant: 'success' })
        setDeleteOpen(false)
        navigate('/r/$resource', { resource: resource.name })
      },
      onError: (error) => {
        toast.toast({ title: 'Delete failed', description: errorMessage(error), variant: 'error' })
      },
    })
  }

  const runAction = (action: ResourceAction) => {
    if (id === undefined) return
    actionMutation.mutate(
      { id, action: action.name },
      {
        onSuccess: (updated) => {
          const initial = initialFormValues(editableFields, updated)
          setFormState({ initial, values: initial })
          setFieldErrors({})
          setPendingAction(null)
          toast.toast({ title: `${action.label} complete`, variant: 'success' })
        },
        onError: (error) => {
          toast.toast({
            title: `${action.label} failed`,
            description: errorMessage(error),
            variant: 'error',
          })
        },
      },
    )
  }

  const isSaving = createMutation.isPending || updateMutation.isPending
  const breadcrumbs = [
    { label: 'Overview', to: '/' },
    { label: resource.pluralLabel, to: '/r/$resource', params: { resource: resource.name } },
    { label: isEdit ? title : `New ${resource.label.toLowerCase()}` },
  ]

  const headerActions = (
    <>
      <Button
        variant="outline"
        data-testid="cancel-button"
        onClick={() => navigate('/r/$resource', { resource: resource.name })}
      >
        Cancel
      </Button>
      {isEdit
        ? allowedActions.map((action) => (
            <Button
              key={action.name}
              variant="secondary"
              className={cn(action.destructive === true && 'border-danger/40 text-danger hover:bg-danger-soft')}
              data-testid={`action-${action.name}`}
              disabled={isSaving || actionMutation.isPending}
              onClick={() => {
                if (action.confirm !== undefined) setPendingAction(action)
                else runAction(action)
              }}
            >
              {action.label}
            </Button>
          ))
        : null}
      {isEdit && resource.can.delete ? (
        <Button
          variant="outline"
          className="border-danger/40 text-danger hover:bg-danger-soft"
          data-testid="delete-button"
          disabled={isSaving}
          onClick={() => setDeleteOpen(true)}
        >
          <Trash aria-hidden="true" className="size-3.5" />
          Delete
        </Button>
      ) : null}
      <Button type="submit" loading={isSaving} data-testid="save-button">
        {isEdit ? 'Save changes' : `Create ${resource.label.toLowerCase()}`}
      </Button>
    </>
  )

  return (
    <>
      <form
        ref={formRef}
        onSubmit={onSubmit}
        noValidate
        data-testid="resource-form"
        className="flex flex-col gap-5"
      >
        <PageHeader
          title={isEdit ? `Edit ${resource.label.toLowerCase()}` : `New ${resource.label.toLowerCase()}`}
          description={
            isEdit
              ? title
              : `Fields are generated from the server's metadata for ${resource.pluralLabel.toLowerCase()}.`
          }
          breadcrumbs={breadcrumbs}
          actions={headerActions}
        />

        {submitError !== null ? (
          <Notice variant="error" title="Could not save" testId="form-error">
            {submitError}
          </Notice>
        ) : null}

        <div
          className={cn(
            'grid gap-5',
            isEdit &&
              (readonlyFields.length > 0 || structuredFields.length > 0) &&
              'lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start',
          )}
        >
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
              <CardDescription>
                {editableFields.length === 0
                  ? 'This resource exposes no editable fields.'
                  : 'Required fields are marked. Changes are validated again on the server.'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {editableFields.length === 0 ? (
                <p className="py-4 text-[13px] text-muted">There is nothing to edit on this resource.</p>
              ) : (
                <div className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
                  {editableFields.map((field) => {
                    const error = fieldErrors[field.name]
                    const required = field.required && !(isEdit && field.type === 'password')
                    const help =
                      isEdit && field.type === 'password'
                        ? 'Leave blank to keep the current password.'
                        : field.help
                    const wide =
                      field.widget !== undefined ||
                      field.type === 'textarea' ||
                      field.type === 'json' ||
                      (field.type === 'select' && field.multiple === true) ||
                      (field.type === 'relation' && field.multiple === true)
                    return (
                      <FormField
                        key={field.name}
                        id={`field-${field.name}`}
                        label={field.label}
                        required={required}
                        help={help}
                        error={error}
                        className={cn(wide && 'sm:col-span-2')}
                      >
                        <FieldInput
                          field={field}
                          id={`field-${field.name}`}
                          value={formState.values[field.name] ?? ''}
                          onChange={(value) => setValue(field.name, value)}
                          invalid={error !== undefined}
                          mode={isEdit ? 'edit' : 'create'}
                          disabled={
                            isSaving ||
                            (isEdit && (field.readonly === true || field.virtual === true))
                          }
                          describedBy={fieldDescribedBy(`field-${field.name}`, help, error)}
                        />
                      </FormField>
                    )
                  })}
                </div>
              )}
            </CardContent>
            <CardFooter className="justify-end">
              <Button
                variant="outline"
                data-testid="cancel-button-footer"
                onClick={() => navigate('/r/$resource', { resource: resource.name })}
              >
                Cancel
              </Button>
              <Button type="submit" loading={isSaving} data-testid="save-button-footer">
                {isEdit ? 'Save changes' : `Create ${resource.label.toLowerCase()}`}
              </Button>
            </CardFooter>
          </Card>

          {isEdit &&
          row !== undefined &&
          (readonlyFields.length > 0 || structuredFields.length > 0) ? (
            <aside className="flex flex-col gap-4">
              {readonlyFields.length > 0 ? <ReadOnlyCard resource={resource} row={row} /> : null}
              {structuredFields.length > 0 ? (
                <StructuredDataCard fields={structuredFields} row={row} />
              ) : null}
            </aside>
          ) : null}
        </div>
      </form>

      {isEdit && row !== undefined ? (
        <div className="mt-5">
          <RelatedRecordsSection parentResource={resource} parentRow={row} />
        </div>
      ) : null}

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Delete ${resource.label.toLowerCase()}?`}
        description={`The record "${title}" will be permanently removed.`}
        confirmLabel="Delete"
        destructive
        loading={deleteMutation.isPending}
        onConfirm={confirmDelete}
      />

      <ConfirmDialog
        open={pendingAction !== null}
        onOpenChange={(open) => {
          if (!open) setPendingAction(null)
        }}
        title={pendingAction?.label ?? 'Run action'}
        description={
          pendingAction?.confirm ??
          `${pendingAction?.label ?? 'Run this action'} on "${title}"?`
        }
        confirmLabel={pendingAction?.label ?? 'Run'}
        destructive={pendingAction?.destructive === true}
        loading={actionMutation.isPending}
        onConfirm={() => {
          if (pendingAction !== null) runAction(pendingAction)
        }}
      />

      {blocker.status === 'blocked' ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) blocker.reset?.()
          }}
          title="Discard unsaved changes?"
          description="You have changes that have not been saved. Leaving this page discards them."
          confirmLabel="Discard changes"
          destructive
          onConfirm={() => {
            allowNavigationRef.current = true
            blocker.proceed?.()
          }}
        />
      ) : null}
    </>
  )
}

export default function ResourceFormPage() {
  const metaQuery = useMetaQuery()
  const params = useParams({ strict: false }) as { resource?: string; id?: string }
  const meta = metaQuery.data
  const resourceName = params.resource ?? ''

  if (meta === undefined) return null
  const resource = meta.resources.find((candidate) => candidate.name === resourceName)
  if (resource === undefined) return <ResourceMissing resourceName={resourceName} />
  return (
    <ResourceFormBody
      key={`${resource.name}:${params.id ?? 'new'}`}
      resource={resource}
      user={meta.user}
      id={params.id}
    />
  )
}
