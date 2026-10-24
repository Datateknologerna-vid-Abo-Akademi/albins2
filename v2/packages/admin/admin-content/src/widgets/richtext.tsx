import type { FieldWidgetProps } from '@albins/admin-react'
import RichTextEditor from '../components/richtext/editor'

/** Adapter from the renderer widget contract to the rich text editor. */
export default function RichTextWidget({
  field,
  id,
  value,
  onChange,
  disabled,
  invalid,
  describedBy,
  testId,
}: FieldWidgetProps) {
  return (
    <RichTextEditor
      id={id}
      value={typeof value === 'string' ? value : ''}
      onChange={onChange}
      disabled={disabled}
      invalid={invalid}
      describedBy={describedBy}
      placeholder={field.placeholder ?? 'Write something worth reading.'}
      testId={testId}
    />
  )
}
