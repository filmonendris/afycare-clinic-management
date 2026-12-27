import { Loader2 } from 'lucide-react'
import { cn } from '../lib/cn.ts'

export interface SpinnerProps {
  label?: string
  className?: string
}

export function Spinner({ label = 'Loading…', className }: SpinnerProps) {
  return (
    <span
      role="status"
      aria-live="polite"
      className={cn('inline-flex items-center gap-2 text-sm text-ink-secondary', className)}
    >
      <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
      <span>{label}</span>
    </span>
  )
}

export function LoadingBlock({
  label = 'Loading…',
  className,
}: SpinnerProps) {
  return (
    <div
      className={cn(
        'flex min-h-32 items-center justify-center rounded-lg border border-border bg-surface p-6',
        className,
      )}
    >
      <Spinner label={label} />
    </div>
  )
}
