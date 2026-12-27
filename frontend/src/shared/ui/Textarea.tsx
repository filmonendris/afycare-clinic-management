import type { Ref, TextareaHTMLAttributes } from 'react'
import { cn } from '../lib/cn.ts'

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean
  ref?: Ref<HTMLTextAreaElement>
}

export function Textarea({
  invalid = false,
  className,
  ref,
  ...props
}: TextareaProps) {
  return (
    <textarea
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        'block w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted transition-colors',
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
