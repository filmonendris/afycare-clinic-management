import { AlertCircle, CheckCircle2, Info, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '../lib/cn.ts'

export type AlertTone = 'info' | 'success' | 'warning' | 'danger'

export interface AlertProps {
  tone?: AlertTone
  title?: string
  children: ReactNode
  actions?: ReactNode
  className?: string
}

const toneConfig: Record<
  AlertTone,
  { container: string; iconColor: string; Icon: typeof Info; role: 'status' | 'alert' }
> = {
  info: {
    container: 'bg-info-tint border-info-border text-ink',
    iconColor: 'text-info',
    Icon: Info,
    role: 'status',
  },
  success: {
    container: 'bg-success-tint border-success-border text-ink',
    iconColor: 'text-success',
    Icon: CheckCircle2,
    role: 'status',
  },
  warning: {
    container: 'bg-warning-tint border-warning-border text-ink',
    iconColor: 'text-warning',
    Icon: TriangleAlert,
    role: 'status',
  },
  danger: {
    container: 'bg-danger-tint border-danger-border text-ink',
    iconColor: 'text-danger',
    Icon: AlertCircle,
    role: 'alert',
  },
}

export function Alert({
  tone = 'info',
  title,
  children,
  actions,
  className,
}: AlertProps) {
  const { container, iconColor, Icon, role } = toneConfig[tone]

  return (
    <div
      role={role}
      className={cn(
        'flex items-start gap-3 rounded-md border px-4 py-3 text-sm',
        container,
        className,
      )}
    >
      <Icon
        className={cn('mt-0.5 h-4 w-4 shrink-0', iconColor)}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title && <p className="font-semibold text-ink">{title}</p>}
        <div className="text-[13px] text-ink-secondary">{children}</div>
        {actions && <div className="pt-2">{actions}</div>}
      </div>
    </div>
  )
}
