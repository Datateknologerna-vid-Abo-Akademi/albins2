import type { FieldWidgetProps } from '@albins/admin-react'
import { NavField } from '../components/nav-field'

/** Adapter from the renderer widget contract to the visual nav editor. */
export default function NavWidget({
  id,
  value,
  onChange,
  disabled,
  invalid,
  describedBy,
  testId,
}: FieldWidgetProps) {
  const serialized = typeof value === 'string' ? value : JSON.stringify(value ?? [])
  return (
    <NavField
      id={id}
      value={serialized}
      onChange={onChange}
      disabled={disabled}
      invalid={invalid}
      describedBy={describedBy}
      testId={testId}
    />
  )
}
