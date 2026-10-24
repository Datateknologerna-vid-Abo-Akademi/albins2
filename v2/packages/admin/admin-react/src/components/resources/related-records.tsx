import type {
  FieldMeta,
  JsonRecord,
  RelatedResourceMeta,
  ResourceMeta,
} from '@albins/admin-contracts'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, Pencil, Plus, RefreshCw, Trash } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { queryKeys } from '../../api/keys'
import { ApiError } from '../../api/client'
import {
  useCreateResourceMutation,
  useDeleteResourceMutation,
  useMetaQuery,
  useResourceDetailQuery,
  useResourceListQuery,
  useUpdateResourceMutation,
} from '../../hooks'
import { cn } from '../../lib/cn'
import { errorMessage, fieldErrorsOf, isValidationError } from '../../lib/errors'
import {
  buildPayload,
  initialFormValues,
  validateRequired,
  type FormValues,
} from '../../lib/field-values'
import { formatFieldValue } from '../../lib/format'
import { getRowId, getRowTitle } from '../../lib/rows'
import { useToast } from '../ui/toast'
import { AdminLink } from '../ui/admin-link'
import { Button } from '../ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '../ui/card'
import { ConfirmDialog } from '../ui/confirm-dialog'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog'
import { fieldDescribedBy, FormField } from '../ui/form-field'
import { Notice } from '../ui/notice'
import { Skeleton } from '../ui/skeleton'
import { FieldInput } from './field-input'

interface EditorState {
  mode: 'create' | 'edit'
  rowId?: string
}

interface RelatedRecordsSectionProps {
  parentResource: ResourceMeta
  parentRow: JsonRecord
}

function relatedLabel(resourceName: string): string {
  return resourceName
    .replace(/[_-]+/g, ' ')
    .replace(/^\w/, (character) => character.toUpperCase())
}

/**
 * Inline child collections on a parent detail page.
 *
 * Each relationship owns its queries and writes through the child resource's
 * own CRUD endpoints. The parent form is never submitted and no parent payload
 * is touched.
 */
export function RelatedRecordsSection({ parentResource, parentRow }: RelatedRecordsSectionProps) {
  const metaQuery = useMetaQuery()
  const related = parentResource.related ?? []
  const parentIdValue = parentRow[parentResource.idField]
  if (related.length === 0 || parentIdValue === null || parentIdValue === undefined) return null
  const parentId = String(parentIdValue)
  if (parentId === '') return null

  const resources = metaQuery.data?.resources ?? []

  return (
    <section className="flex flex-col gap-3" data-testid="related-records">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-[16px] font-semibold tracking-tight text-ink">Related records</h2>
        <p className="text-[12.5px] leading-relaxed text-muted">
          Child records saved separately from this {parentResource.label.toLowerCase()}.
        </p>
      </div>
      <div className="flex flex-col gap-4">
        {related.map((relation) => {
          const child = resources.find((entry) => entry.name === relation.resource)
          if (child === undefined) {
            return (
              <MissingRelatedCard
                key={`${relation.resource}.${relation.foreignKey}`}
                relation={relation}
                parentId={parentId}
              />
            )
          }
          return (
            <RelatedChildPanel
              key={`${relation.resource}.${relation.foreignKey}`}
              parentResource={parentResource}
              child={child}
              relation={relation}
              parentId={parentId}
            />
          )
        })}
      </div>
    </section>
  )
}

function MissingRelatedCard({
  relation,
  parentId,
}: {
  relation: RelatedResourceMeta
  parentId: string
}) {
  const label = relation.label ?? relatedLabel(relation.resource)
  return (
    <Card>
      <CardHeader>
        <CardTitle>{label}</CardTitle>
        <CardDescription>This child resource is not available in the current metadata.</CardDescription>
      </CardHeader>
      <CardContent>
        <AdminLink
          to="/r/$resource"
          params={{ resource: relation.resource }}
          search={{ [`filter.${relation.foreignKey}`]: parentId }}
          className="inline-flex items-center gap-1 text-[12.5px] font-medium text-accent underline-offset-4 hover:underline"
        >
          Open filtered list
          <ArrowUpRight aria-hidden="true" className="size-3.5" />
        </AdminLink>
      </CardContent>
    </Card>
  )
}

function RelatedChildPanel({
  parentResource,
  child,
  relation,
  parentId,
}: {
  parentResource: ResourceMeta
  child: ResourceMeta
  relation: RelatedResourceMeta
  parentId: string
}) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [editor, setEditor] = useState<EditorState | null>(null)
  const [deleteRow, setDeleteRow] = useState<JsonRecord | null>(null)

  const listInput = useMemo(
    () => ({
      page: 1,
      pageSize: 100,
      filter: { [relation.foreignKey]: parentId },
    }),
    [parentId, relation.foreignKey],
  )
  const listQuery = useResourceListQuery(child.can.view ? child.name : '', listInput)
  const deleteMutation = useDeleteResourceMutation(child.name)

  const label = relation.label ?? child.pluralLabel
  const total = listQuery.data?.total
  const rows = listQuery.data?.rows ?? []
  const atLimit =
    relation.multiple === false && (listQuery.isPending || (total ?? 0) >= 1)
  const canAdd = child.can.create && !atLimit
  const canEdit = child.can.update
  const canDelete = child.can.delete
  const showActions = canEdit || canDelete
  const columns = useMemo(() => {
    const names = child.list.columns.length > 0 ? child.list.columns : [child.titleField]
    return names.flatMap((name) => {
      const field = child.fields.find((entry) => entry.name === name)
      if (field?.hidden === true) return []
      return [{ name, field, label: field?.label ?? relatedLabel(name) }]
    })
  }, [child])

  const refreshParent = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.resource(parentResource.name) })
  }

  const handleSaved = () => {
    setEditor(null)
    refreshParent()
  }

  const confirmDelete = () => {
    if (deleteRow === null) return
    const id = getRowId(deleteRow, child.idField)
    if (id === null) {
      toast.toast({ title: 'Cannot address this record', variant: 'error' })
      return
    }
    deleteMutation.mutate(id, {
      onSuccess: () => {
        toast.toast({ title: `${child.label} deleted`, variant: 'success' })
        setDeleteRow(null)
        refreshParent()
      },
      onError: (error) => {
        toast.toast({ title: 'Delete failed', description: errorMessage(error), variant: 'error' })
      },
    })
  }

  const description = (() => {
    if (!child.can.view) return 'You do not have permission to view these records.'
    if (listQuery.isPending) return 'Loading records...'
    if (listQuery.isError) return 'Could not load records.'
    if (total === undefined) return label
    const noun = total === 1 ? child.label.toLowerCase() : child.pluralLabel.toLowerCase()
    return `${total} ${noun}`
  })()

  if (!child.can.view) {
    return (
      <Card data-testid={`related-panel-${child.name}-${relation.foreignKey}`}>
        <CardHeader>
          <CardTitle>{label}</CardTitle>
          <CardDescription>You do not have permission to view these records.</CardDescription>
        </CardHeader>
      </Card>
    )
  }

  return (
    <>
      <Card data-testid={`related-panel-${child.name}-${relation.foreignKey}`}>
        <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <CardTitle>{label}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <AdminLink
              to="/r/$resource"
              params={{ resource: child.name }}
              search={{ [`filter.${relation.foreignKey}`]: parentId }}
              data-testid={`related-full-list-${child.name}-${relation.foreignKey}`}
              className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              Full list
              <ArrowUpRight aria-hidden="true" className="size-3" />
            </AdminLink>
            {canAdd ? (
              <Button
                size="sm"
                variant="secondary"
                data-testid={`related-add-${child.name}-${relation.foreignKey}`}
                onClick={() => setEditor({ mode: 'create' })}
              >
                <Plus aria-hidden="true" className="size-3.5" />
                Add {child.label.toLowerCase()}
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {listQuery.isPending ? (
            <div className="flex flex-col gap-2 px-4 py-3.5" aria-label="Loading related records">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          ) : listQuery.isError ? (
            <div className="p-4">
              <Notice variant="error" title="Could not load related records">
                <div className="flex flex-col items-start gap-2">
                  <p>{errorMessage(listQuery.error)}</p>
                  <Button size="sm" variant="outline" onClick={() => void listQuery.refetch()}>
                    <RefreshCw aria-hidden="true" className="size-3.5" />
                    Retry
                  </Button>
                </div>
              </Notice>
            </div>
          ) : rows.length === 0 ? (
            <div className="flex flex-col items-start gap-1 px-4 py-5" data-testid={`related-empty-${child.name}`}>
              <p className="text-[13px] text-ink">No {child.pluralLabel.toLowerCase()} yet.</p>
              <p className="text-[12px] text-muted">
                {canAdd
                  ? `Use "Add ${child.label.toLowerCase()}" to create the first record.`
                  : 'Nothing has been linked to this record.'}
              </p>
            </div>
          ) : (
            <div className="max-h-[360px] overflow-auto">
              <table className="w-full min-w-[480px] text-left text-[12.5px]" data-testid={`related-table-${child.name}`}>
                <thead className="sticky top-0 z-[1] border-b border-line bg-surface-2 text-[10.5px] uppercase tracking-[0.06em] text-muted">
                  <tr>
                    {columns.map((column) => (
                      <th key={column.name} scope="col" className="whitespace-nowrap px-4 py-2 font-semibold">
                        {column.label}
                      </th>
                    ))}
                    {showActions ? (
                      <th scope="col" className="w-20 px-4 py-2 text-right font-semibold">
                        <span className="sr-only">Actions</span>
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((row, index) => {
                    const id = getRowId(row, child.idField)
                    return (
                      <tr key={id ?? `row-${index}`} className="align-middle">
                        {columns.map((column) => {
                          const value = row[column.name]
                          const text = formatFieldValue(value, column.field)
                          return (
                            <td
                              key={column.name}
                              className={cn(
                                'max-w-[18rem] truncate px-4 py-2',
                                column.name === child.titleField ? 'font-medium text-ink' : 'text-muted',
                              )}
                              title={text}
                            >
                              {text}
                            </td>
                          )
                        })}
                        {showActions ? (
                          <td className="px-4 py-2">
                            <div className="flex items-center justify-end gap-1">
                              {canEdit ? (
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="size-7"
                                  aria-label={`Edit ${getRowTitle(row, child.titleField, child.idField)}`}
                                  data-testid={`related-edit-${child.name}-${id ?? index}`}
                                  disabled={id === null}
                                  onClick={() => {
                                    if (id !== null) setEditor({ mode: 'edit', rowId: id })
                                  }}
                                >
                                  <Pencil aria-hidden="true" className="size-3.5" />
                                </Button>
                              ) : null}
                              {canDelete ? (
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="size-7 text-danger hover:bg-danger-soft"
                                  aria-label={`Delete ${getRowTitle(row, child.titleField, child.idField)}`}
                                  data-testid={`related-delete-${child.name}-${id ?? index}`}
                                  disabled={id === null}
                                  onClick={() => setDeleteRow(row)}
                                >
                                  <Trash aria-hidden="true" className="size-3.5" />
                                </Button>
                              ) : null}
                            </div>
                          </td>
                        ) : null}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
        {total !== undefined && total > rows.length ? (
          <CardFooter className="justify-between">
            <span className="text-[11.5px] text-muted">
              Showing {rows.length} of {total}. Use the full list to browse everything.
            </span>
            <AdminLink
              to="/r/$resource"
              params={{ resource: child.name }}
              search={{ [`filter.${relation.foreignKey}`]: parentId }}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-accent underline-offset-4 hover:underline"
            >
              Open full list
              <ArrowUpRight aria-hidden="true" className="size-3" />
            </AdminLink>
          </CardFooter>
        ) : null}
      </Card>

      {editor !== null ? (
        <ChildEditorDialog
          parentResource={parentResource}
          child={child}
          relation={relation}
          parentId={parentId}
          editor={editor}
          onClose={() => setEditor(null)}
          onSaved={handleSaved}
        />
      ) : null}

      <ConfirmDialog
        open={deleteRow !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteRow(null)
        }}
        title={`Delete ${child.label.toLowerCase()}?`}
        description={
          deleteRow === null
            ? undefined
            : `"${getRowTitle(deleteRow, child.titleField, child.idField)}" will be permanently removed.`
        }
        confirmLabel="Delete"
        destructive
        loading={deleteMutation.isPending}
        onConfirm={confirmDelete}
      />
    </>
  )
}

function ChildEditorDialog({
  parentResource,
  child,
  relation,
  parentId,
  editor,
  onClose,
  onSaved,
}: {
  parentResource: ResourceMeta
  child: ResourceMeta
  relation: RelatedResourceMeta
  parentId: string
  editor: EditorState
  onClose: () => void
  onSaved: () => void
}) {
  const isEdit = editor.mode === 'edit'
  const detailQuery = useResourceDetailQuery(child.name, editor.rowId ?? '', isEdit)
  const title = isEdit ? `Edit ${child.label.toLowerCase()}` : `Add ${child.label.toLowerCase()}`

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent className="max-w-2xl" data-testid={`related-editor-${child.name}`}>
        {isEdit && detailQuery.isPending ? (
          <>
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription>Loading the current record...</DialogDescription>
            </DialogHeader>
            <DialogBody className="flex flex-col gap-3">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-2/3" />
            </DialogBody>
          </>
        ) : isEdit && detailQuery.isError ? (
          <>
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription>Could not load this record.</DialogDescription>
            </DialogHeader>
            <DialogBody>
              <Notice variant="error" title="Could not load related record">
                {errorMessage(detailQuery.error)}
              </Notice>
            </DialogBody>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                Close
              </Button>
            </DialogFooter>
          </>
        ) : (
          <ChildEditorForm
            parentResource={parentResource}
            child={child}
            relation={relation}
            parentId={parentId}
            row={isEdit ? detailQuery.data : undefined}
            onClose={onClose}
            onSaved={onSaved}
            title={title}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function ChildEditorForm({
  parentResource,
  child,
  relation,
  parentId,
  row,
  title,
  onClose,
  onSaved,
}: {
  parentResource: ResourceMeta
  child: ResourceMeta
  relation: RelatedResourceMeta
  parentId: string
  row: JsonRecord | undefined
  title: string
  onClose: () => void
  onSaved: () => void
}) {
  const isEdit = row !== undefined
  const toast = useToast()
  const createMutation = useCreateResourceMutation(child.name, child.idField)
  const updateMutation = useUpdateResourceMutation(child.name, child.idField)
  const formRef = useRef<HTMLFormElement | null>(null)

  const fields = useMemo(
    () =>
      child.fields.filter(
        (field) =>
          field.hidden !== true &&
          field.readonly !== true &&
          field.virtual !== true &&
          field.name !== relation.foreignKey &&
          field.name !== child.idField &&
          (!isEdit || field.createOnly !== true),
      ),
    [child, isEdit, relation.foreignKey],
  )

  const [values, setValues] = useState<FormValues>(() => initialFormValues(fields, row))
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const saving = createMutation.isPending || updateMutation.isPending

  const setValue = (name: string, value: FormValues[string]) => {
    setValues((current) => ({ ...current, [name]: value }))
    setFieldErrors((current) => {
      if (current[name] === undefined) return current
      const next = { ...current }
      delete next[name]
      return next
    })
  }

  const focusFirstInvalid = () => {
    requestAnimationFrame(() => {
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    })
  }

  const handleApiError = (error: ApiError) => {
    if (isValidationError(error)) {
      const inline = Object.fromEntries(
        Object.entries(fieldErrorsOf(error)).map(([field, messages]) => [field, messages.join(' ')]),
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
    if (saving) return
    const mode = isEdit ? 'edit' : 'create'
    const requiredErrors = validateRequired(fields, values)
    const { payload, errors } = buildPayload(fields, values, mode)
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
      payload[relation.foreignKey] = parentId
      createMutation.mutate(payload, {
        onSuccess: () => {
          toast.toast({ title: `${child.label} added`, variant: 'success' })
          onSaved()
        },
        onError: handleApiError,
      })
      return
    }

    const id = getRowId(row, child.idField)
    if (id === null) {
      setSubmitError(`This record has no "${child.idField}" value.`)
      return
    }
    updateMutation.mutate(
      { id, body: payload },
      {
        onSuccess: () => {
          toast.toast({ title: `${child.label} updated`, variant: 'success' })
          onSaved()
        },
        onError: handleApiError,
      },
    )
  }

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      noValidate
      data-testid={`related-editor-form-${child.name}`}
      className="flex flex-col"
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          Saved immediately through the {child.pluralLabel.toLowerCase()} API. The parent{' '}
          {parentResource.label.toLowerCase()} record is not changed.
        </DialogDescription>
      </DialogHeader>
      <DialogBody className="flex flex-col gap-4">
        {submitError !== null ? (
          <Notice variant="error" title="Could not save">
            {submitError}
          </Notice>
        ) : null}
        {fields.length === 0 ? (
          <p className="text-[13px] text-muted">There are no editable fields on this child resource.</p>
        ) : (
          <div className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
            {fields.map((field) => {
              const error = fieldErrors[field.name]
              const wide =
                field.widget !== undefined ||
                field.type === 'textarea' ||
                field.type === 'json' ||
                (field.type === 'select' && field.multiple === true) ||
                (field.type === 'relation' && field.multiple === true)
              return (
                <FormField
                  key={field.name}
                  id={`related-${child.name}-${field.name}`}
                  label={field.label}
                  required={field.required}
                  help={field.help}
                  error={error}
                  className={cn(wide && 'sm:col-span-2')}
                >
                  <FieldInput
                    field={field}
                    id={`related-${child.name}-${field.name}`}
                    value={values[field.name] ?? ''}
                    onChange={(value) => setValue(field.name, value)}
                    invalid={error !== undefined}
                    mode={isEdit ? 'edit' : 'create'}
                    disabled={saving}
                    describedBy={fieldDescribedBy(
                      `related-${child.name}-${field.name}`,
                      field.help,
                      error,
                    )}
                  />
                </FormField>
              )
            })}
          </div>
        )}
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" loading={saving} data-testid={`related-save-${child.name}`}>
          {isEdit ? 'Save changes' : `Add ${child.label.toLowerCase()}`}
        </Button>
      </DialogFooter>
    </form>
  )
}
