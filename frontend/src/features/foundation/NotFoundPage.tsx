import { FileQuestion } from 'lucide-react'
import { Link } from 'react-router'
import { EmptyState, Panel, PanelBody } from '../../shared/ui/index.ts'

export function NotFoundPage() {
  return (
    <Panel className="max-w-xl mx-auto mt-8">
      <PanelBody>
        <EmptyState
          icon={FileQuestion}
          title="Page not found"
          description="The page you requested does not exist in AfyaCare."
          action={
            <Link
              to="/"
              className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-white hover:bg-primary-hover transition-colors"
            >
              Back to Overview
            </Link>
          }
        />
      </PanelBody>
    </Panel>
  )
}
