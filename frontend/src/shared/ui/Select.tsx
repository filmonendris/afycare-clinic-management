import type { Ref, SelectHTMLAttributes } from 'react'
import { cn } from '../lib/cn.ts'

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean
  ref?: Ref<HTMLSelectElement>
}

export function Select({
  invalid = false,
  className,
  ref,
  children,
  ...props
}: SelectProps) {
  return (
    <select
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        'block w-full h-9 rounded-md border bg-surface px-3 text-sm text-ink transition-colors',
        'disabled:bg-surface-subtle disabled:text-ink-muted disabled:cursor-not-allowed',
        invalid
          ? 'border-danger focus-visible:outline-danger'
          : 'border-border-strong hover:border-ink-muted focus-visible:border-primary',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  )
}
