import type { InputHTMLAttributes, Ref } from 'react'
import { cn } from '../lib/cn.ts'

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean
  ref?: Ref<HTMLInputElement>
}

export function Input({
  invalid = false,
  className,
  ref,
  ...props
}: InputProps) {
  return (
    <input
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        'block w-full h-9 rounded-md border bg-surface px-3 text-sm text-ink placeholder:text-ink-muted transition-colors',
        'disabled:bg-surface-subtle disabled:text-ink-muted disabled:cursor-not-allowed',
        invalid
          ? 'border-danger focus-visible:outline-danger'
          : 'border-border-strong hover:border-ink-muted focus-visible:border-primary',
        className,
      )}
      {...props}
    />
  )
}
