import type { FieldMeta } from '@albins/admin-contracts'
import { Suspense } from 'react'
import { getFieldWidget } from '../../widgets'
import { Input } from '../ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { Skeleton } from '../ui/skeleton'
import { Switch } from '../ui/switch'
import { Textarea } from '../ui/textarea'
import type { FormValue } from '../../lib/field-values'
import { OptionChecklist } from './option-checklist'
import { RelationField } from './relation-field'

const NOT_SET_VALUE = '__not_set__'

export interface FieldInputProps {
  field: FieldMeta
  id: string
  value: FormValue
  onChange: (value: FormValue) => void
  invalid?: boolean
  describedBy?: string
  disabled?: boolean
  mode?: 'create' | 'edit'
}

function SelectInput({
  field,
  id,
  value,
  onChange,
  invalid,
  describedBy,
  disabled,
}: FieldInputProps) {
  const options = field.options ?? []
  const current = typeof value === 'string' ? value : ''

  // A select with no declared options cannot be answered from a list. Fall back
  // to a text control instead of showing an empty menu, and keep the value
  // round-tripping so the server can validate it.
  if (options.length === 0) {
    return (
      <Input
        id={id}
        disabled={disabled}
        data-testid={`field-${field.name}`}
        value={current}
        placeholder={field.placeholder ?? 'No options are defined for this field'}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
      />
    )
  }

  return (
    <Select
      value={current === '' ? (field.required ? undefined : NOT_SET_VALUE) : current}
      onValueChange={(next) => onChange(next === NOT_SET_VALUE ? '' : next)}
      disabled={disabled}
    >
      <SelectTrigger
        id={id}
        data-testid={`field-${field.name}`}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className="w-full"
      >
        <SelectValue placeholder={field.placeholder ?? 'Select an option'} />
      </SelectTrigger>
      <SelectContent>
        {field.required ? null : <SelectItem value={NOT_SET_VALUE}>Not set</SelectItem>}
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function MultiSelectInput({
  field,
  id,
  value,
  onChange,
  invalid,
  describedBy,
  disabled,
}: FieldInputProps) {
  const selected = Array.isArray(value) ? value : []
  if ((field.options ?? []).length === 0) {
    return (
      <div
        id={id}
        data-testid={`field-${field.name}`}
        role="group"
        aria-labelledby={`${id}-label`}
        aria-describedby={describedBy}
        className="rounded-md border border-line bg-surface px-3 py-2 text-[12px] text-muted"
      >
        No options are defined for this field.
      </div>
    )
  }
  return (
    <OptionChecklist
      id={id}
      field={field}
      value={selected}
      onChange={onChange}
      invalid={invalid}
      describedBy={describedBy}
      disabled={disabled}
    />
  )
}

/** Maps one FieldMeta type to the matching control. */
export function FieldInput(props: FieldInputProps) {
  const { field, id, value, onChange, invalid, describedBy, disabled = false, mode = 'create' } = props

  if (field.widget !== undefined) {
    const Widget = getFieldWidget(field.widget)
    if (Widget === undefined) {
      return (
        <div
          role="alert"
          data-testid={`field-${field.name}-widget-missing`}
          className="rounded-md border border-warning/40 bg-warning/5 px-3 py-2.5 text-[12px] leading-relaxed text-ink"
        >
          <p className="font-medium">Widget not installed</p>
          <p className="mt-1 text-muted">
            This field uses the <span className="font-mono text-[11px]">{field.widget}</span> widget,
            but this app has not registered it. Install the package that provides the widget, or
            remove <span className="font-mono text-[11px]">widget</span> from the field metadata.
          </p>
        </div>
      )
    }
    return (
      <Suspense
        fallback={
          <div className="rounded-md border border-line bg-surface p-4">
            <Skeleton className="h-40 w-full" />
          </div>
        }
      >
        <Widget
          field={field}
          id={id}
          value={value}
          onChange={(next) => onChange(next as FormValue)}
          invalid={invalid ?? false}
          describedBy={describedBy}
          disabled={disabled}
          mode={mode}
          testId={`field-${field.name}`}
        />
      </Suspense>
    )
  }

  const common = {
    id,
    disabled,
    'data-testid': `field-${field.name}`,
    'aria-invalid': invalid || undefined,
    'aria-describedby': describedBy,
  }

  switch (field.type) {
    case 'textarea':
      return (
        <Textarea
          {...common}
          rows={5}
          value={typeof value === 'string' ? value : ''}
          placeholder={field.placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      )
    case 'json':
      return (
        <div className="rounded-md border border-line bg-surface-2 px-3 py-2 text-[12px] leading-relaxed text-muted">
          Structured data is managed through import and export, not inline in this admin.
        </div>
      )
    case 'email':
      return (
        <Input
          {...common}
          type="email"
          autoComplete="email"
          value={typeof value === 'string' ? value : ''}
          placeholder={field.placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      )
    case 'password':
      return (
        <Input
          {...common}
          type="password"
          autoComplete="new-password"
          value={typeof value === 'string' ? value : ''}
          placeholder={
            field.placeholder ??
            (mode === 'edit' ? 'Leave blank to keep the current password' : 'Choose a password')
          }
          onChange={(event) => onChange(event.target.value)}
        />
      )
    case 'number':
      return (
        <Input
          {...common}
          type="number"
          inputMode="decimal"
          min={field.min}
          max={field.max}
          step={field.step}
          value={typeof value === 'string' ? value : ''}
          placeholder={field.placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      )
    case 'date':
      return (
        <Input
          {...common}
          type="date"
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => onChange(event.target.value)}
        />
      )
    case 'datetime':
      return (
        <Input
          {...common}
          type="datetime-local"
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => onChange(event.target.value)}
        />
      )
    case 'boolean':
      return (
        <Switch
          id={id}
          data-testid={`field-${field.name}`}
          checked={value === true}
          disabled={disabled}
          aria-labelledby={`${id}-label`}
          aria-describedby={describedBy}
          onCheckedChange={(checked) => onChange(checked)}
        />
      )
    case 'select':
      return field.multiple === true ? (
        <MultiSelectInput {...props} />
      ) : (
        <SelectInput {...props} />
      )
    case 'relation':
      return (
        <RelationField
          field={field}
          id={id}
          value={Array.isArray(value) ? value : typeof value === 'string' ? value : ''}
          onChange={onChange}
          invalid={invalid}
          describedBy={describedBy}
          disabled={disabled}
          testId={`field-${field.name}`}
        />
      )
    default:
      return (
        <Input
          {...common}
          value={typeof value === 'string' ? value : ''}
          placeholder={field.placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      )
  }
}
