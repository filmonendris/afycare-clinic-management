import { useId } from 'react'
import type { ReactNode } from 'react'
import { cn } from '../lib/cn.ts'

export interface FormFieldRenderProps {
  id: string
  invalid: boolean
  'aria-describedby': string | undefined
}

export interface FormFieldProps {
  label: string
  required?: boolean
  hint?: string
  error?: string
  className?: string
  children: (props: FormFieldRenderProps) => ReactNode
}

/**
 * Connects a form label, optional helper text, and validation error
 * to its control with accessible aria attributes.
 */
export function FormField({
  label,
  required = false,
  hint,
  error,
  className,
  children,
}: FormFieldProps) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined

  return (
    <div className={cn('space-y-1.5', className)}>
      <label
        htmlFor={id}
        className="block text-[13px] font-medium text-ink"
      >
        {label}
        {required && (
          <span className="ml-0.5 text-danger" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children({
        id,
        invalid: Boolean(error),
        'aria-describedby': describedBy,
      })}
      {hint && !error && (
        <p id={hintId} className="text-xs text-ink-secondary">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
