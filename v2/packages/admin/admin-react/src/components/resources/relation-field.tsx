import type { FieldMeta } from '@albins/admin-contracts'
import { useState } from 'react'
import { useResourceOptionsQuery } from '../../hooks'
import { errorMessage } from '../../lib/errors'
import { useDebouncedValue } from '../../lib/use-debounced-value'
import { Combobox } from '../ui/combobox'
import { Input } from '../ui/input'

export interface RelationFieldProps {
  field: FieldMeta
  id: string
  value: string | string[]
  onChange: (value: string | string[]) => void
  invalid?: boolean
  describedBy?: string
  disabled?: boolean
  testId?: string
}

/** Relation control backed by the options endpoint, with server side search. */
export function RelationField({
  field,
  id,
  value,
  onChange,
  invalid = false,
  describedBy,
  disabled = false,
  testId,
}: RelationFieldProps) {
  const relation = field.relation
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search, 250)
  const optionsQuery = useResourceOptionsQuery(
    relation?.resource ?? '',
    debouncedSearch,
    relation !== undefined && !disabled,
  )

  if (relation === undefined) {
    return (
      <Input
        id={id}
        value={typeof value === 'string' ? value : value.join(', ')}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
      />
    )
  }

  const multiple = field.multiple === true
  const values = multiple
    ? Array.isArray(value)
      ? value
      : []
    : typeof value === 'string' && value !== ''
      ? [value]
      : []

  return (
    <div className="flex flex-col gap-1">
      <Combobox
        id={id}
        options={optionsQuery.data ?? []}
        values={values}
        multiple={multiple}
        loading={optionsQuery.isFetching}
        disabled={disabled}
        invalid={invalid}
        describedBy={describedBy}
        placeholder={`Select ${field.label.toLowerCase()}`}
        searchPlaceholder={`Search ${relation.resource}`}
        testId={testId}
        onSearchChange={setSearch}
        onChange={(next) => onChange(multiple ? next : (next[0] ?? ''))}
      />
      {optionsQuery.isError ? (
        <p role="status" className="text-[11.5px] text-danger">
          Could not load options: {errorMessage(optionsQuery.error)}
        </p>
      ) : null}
    </div>
  )
}
