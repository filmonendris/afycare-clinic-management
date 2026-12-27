import {
  Activity,
  ClipboardList,
  CreditCard,
  LayoutGrid,
  Menu,
  ShieldCheck,
  Stethoscope,
  Users,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { NavLink, Outlet } from 'react-router'
import { cn } from '../shared/lib/cn.ts'
import { CLINIC_TIMEZONE, formatClinicDate } from '../shared/lib/format.ts'
import { Badge } from '../shared/ui/index.ts'

interface NavItem {
  label: string
  to: string
  icon: LucideIcon
  end?: boolean
}

interface NavGroup {
  heading: string
  items: ReadonlyArray<NavItem>
}

const navGroups: ReadonlyArray<NavGroup> = [
  {
    heading: 'Workspace',
    items: [{ label: 'Overview', to: '/', icon: LayoutGrid, end: true }],
  },
  {
    heading: 'Clinic Departments',
    items: [
      { label: 'Reception', to: '/reception', icon: Users },
      { label: 'Nursing & Triage', to: '/nursing', icon: Activity },
      { label: 'Consultation', to: '/consultations', icon: Stethoscope },
      { label: 'Cashier & Billing', to: '/cashier', icon: CreditCard },
    ],
  },
  {
    heading: 'Administration',
    items: [
      { label: 'Staff & Roles', to: '/staff', icon: ShieldCheck },
      { label: 'Audit Log', to: '/audit', icon: ClipboardList },
    ],
  },
]

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
      {navGroups.map((group) => (
        <div key={group.heading} className="space-y-1">
          <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            {group.heading}
          </p>
          <ul className="space-y-0.5">
            {group.items.map(({ label, to, icon: Icon, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-primary-tint text-primary-hover'
                        : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className={cn(
                          'h-4 w-4 shrink-0',
                          isActive ? 'text-primary' : 'text-ink-muted',
                        )}
                        aria-hidden="true"
                      />
                      <span className="truncate">{label}</span>
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}

function BrandMark() {
  return (
    <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-border px-4">
      <div
        className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-white"
        aria-hidden="true"
      >
        <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor">
          <path d="M8.5 3.5a.75.75 0 0 1 .75-.75h1.5a.75.75 0 0 1 .75.75v5h5a.75.75 0 0 1 .75.75v1.5a.75.75 0 0 1-.75.75h-5v5a.75.75 0 0 1-.75.75h-1.5a.75.75 0 0 1-.75-.75v-5h-5a.75.75 0 0 1-.75-.75v-1.5a.75.75 0 0 1 .75-.75h5v-5Z" />
        </svg>
      </div>
      <div className="min-w-0 leading-tight">
        <p className="truncate text-[15px] font-semibold text-ink">AfyaCare</p>
        <p className="truncate text-[11px] text-ink-muted">Primary Clinic</p>
      </div>
    </div>
  )
}

export function AppShell() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [todayLabel] = useState(() => formatClinicDate(new Date()))

  return (
    <div className="min-h-svh flex bg-canvas text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:shrink-0 lg:flex-col border-r border-border bg-surface">
        <BrandMark />
        <SidebarNav />
        <div className="border-t border-border px-4 py-3 text-xs text-ink-muted">
          <p className="font-medium text-ink-secondary">Foundation Stage</p>
          <p className="mt-0.5">Timezone: {CLINIC_TIMEZONE}</p>
        </div>
      </aside>

      {/* Mobile navigation drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-ink/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-64 max-w-[85vw] flex-col bg-surface border-r border-border shadow-[var(--shadow-dialog)]">
            <div className="flex items-center justify-between border-b border-border pr-2">
              <BrandMark />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-md p-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <SidebarNav onNavigate={() => setMobileMenuOpen(false)} />
          </aside>
        </div>
      )}

      {/* Main workspace column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border bg-surface px-4 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border text-ink-secondary hover:bg-surface-subtle hover:text-ink lg:hidden cursor-pointer"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="text-sm font-medium text-ink-secondary">
              Clinic Operations Workspace
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-[13px] text-ink-secondary tabular-nums">
              {todayLabel}
            </span>
            <Badge tone="neutral">Auth pending (Step 4)</Badge>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 px-4 py-6 lg:px-8 lg:py-7 max-w-6xl w-full mx-auto focus:outline-none"
        >
          <Outlet />
        </main>
      </div>
    </div>
  )
}
