import type { LucideIcon } from 'lucide-react'
import { Link } from 'react-router'
import { Badge, EmptyState, Panel, PanelBody } from '../../shared/ui/index.ts'

export interface ModulePlaceholderPageProps {
  title: string
  description: string
  plannedPhase: string
  icon: LucideIcon
}

export function ModulePlaceholderPage({
  title,
  description,
  plannedPhase,
  icon,
}: ModulePlaceholderPageProps) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">
            {title}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">{description}</p>
        </div>
        <Badge tone="neutral">{plannedPhase}</Badge>
      </div>

      <Panel>
        <PanelBody>
          <EmptyState
            icon={icon}
            title={`${title} is not implemented yet`}
            description="This route is a navigation placeholder from Step 1. No patient, clinical, or financial data is stored or displayed here."
            action={
              <Link
                to="/"
                className="inline-flex h-9 items-center justify-center rounded-md border border-border-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-subtle transition-colors"
              >
                Return to Overview
              </Link>
            }
          />
        </PanelBody>
      </Panel>
    </div>
  )
}
