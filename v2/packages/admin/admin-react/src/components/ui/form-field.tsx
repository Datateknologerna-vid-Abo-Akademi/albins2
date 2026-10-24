import type { ReactNode } from 'react'
import { CircleAlert } from 'lucide-react'
import { cn } from '../../lib/cn'
import { Label } from './label'

/** Build the aria-describedby value for a field with help and error copy. */
export function fieldDescribedBy(
  id: string,
  help: string | undefined,
  error: string | undefined,
): string | undefined {
  const ids = [help ? `${id}-help` : null, error ? `${id}-error` : null].filter(
    (value): value is string => value !== null,
  )
  return ids.length === 0 ? undefined : ids.join(' ')
}

export interface FormFieldProps {
  id: string
  label: string
  required?: boolean
  help?: string
  error?: string
  children: ReactNode
  className?: string
  labelAction?: ReactNode
}

export function FormField({
  id,
  label,
  required = false,
  help,
  error,
  children,
  className,
  labelAction,
}: FormFieldProps) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <div className="flex items-baseline justify-between gap-2">
        <Label id={`${id}-label`} htmlFor={id}>
          {label}
          {required ? (
            <>
              <span aria-hidden="true" className="ml-0.5 text-danger">
                *
              </span>
              <span className="sr-only"> (required)</span>
            </>
          ) : null}
        </Label>
        {labelAction}
      </div>
      {children}
      {help ? (
        <p id={`${id}-help`} className="text-[12px] leading-relaxed text-muted">
          {help}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="flex items-start gap-1 text-[12px] leading-relaxed text-danger">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  )
}
