import { Link } from 'react-router'
import { CLINIC_CURRENCY, CLINIC_TIMEZONE } from '../../shared/lib/format.ts'
import {
  Alert,
  Badge,
  Panel,
  PanelBody,
  PanelHeader,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../shared/ui/index.ts'

interface ModuleRow {
  name: string
  path: string
  scope: string
  status: 'Planned' | 'Step 4'
}

const modules: ReadonlyArray<ModuleRow> = [
  {
    name: 'Reception',
    path: '/reception',
    scope: 'Patient registration, search, appointments, walk-ins, and queue.',
    status: 'Planned',
  },
  {
    name: 'Nursing & Triage',
    path: '/nursing',
    scope: 'Vital signs and triage assessment.',
    status: 'Planned',
  },
  {
    name: 'Consultation',
    path: '/consultations',
    scope: 'Clinician notes, diagnoses, treatment plans, and prescriptions.',
    status: 'Planned',
  },
  {
    name: 'Cashier & Billing',
    path: '/cashier',
    scope: 'Invoices, traceable payments, voids/reversals, receipts, daily totals.',
    status: 'Planned',
  },
  {
    name: 'Staff & Roles',
    path: '/staff',
    scope: 'Individual accounts, multi-role assignment, deactivation.',
    status: 'Step 4',
  },
  {
    name: 'Audit Log',
    path: '/audit',
    scope: 'Append-only record of security and record-change events.',
    status: 'Step 4',
  },
]

export function OverviewPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold tracking-tight text-ink">
          System Foundation
        </h1>
        <p className="text-sm text-ink-secondary">
          Frontend design system and routing base are active. Clinical and
          financial modules are not implemented yet.
        </p>
      </div>

      <Alert tone="info" title="No live clinic data connected">
        Backend API, MySQL database migrations, and staff authentication are
        scheduled in subsequent steps. Do not enter real patient information.
      </Alert>

      <Panel>
        <PanelHeader
          title="Module Implementation Status"
          description="Planned scope for the four clinic departments and administration."
        />
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow className="hover:bg-transparent">
                <TableHeaderCell>Module</TableHeaderCell>
                <TableHeaderCell>Workflow Scope</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {modules.map((mod) => (
                <TableRow key={mod.path}>
                  <TableCell className="font-medium whitespace-nowrap">
                    <Link
                      to={mod.path}
                      className="text-primary hover:text-primary-hover hover:underline"
                    >
                      {mod.name}
                    </Link>
                  </TableCell>
                  <TableCell className="text-[13px] text-ink-secondary">
                    {mod.scope}
                  </TableCell>
                  <TableCell>
                    <Badge tone={mod.status === 'Step 4' ? 'info' : 'neutral'}>
                      {mod.status === 'Step 4' ? 'Scheduled (Step 4)' : 'Planned'}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Panel>

      <Panel>
        <PanelHeader
          title="Configured Clinic Defaults"
          description="Locked baseline conventions shared across frontend and backend."
        />
        <PanelBody>
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-sm">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                Currency
              </dt>
              <dd className="mt-1 font-medium text-ink tabular-nums">
                {CLINIC_CURRENCY} (DECIMAL(12, 2))
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                Display Timezone
              </dt>
              <dd className="mt-1 font-medium text-ink">{CLINIC_TIMEZONE}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                Storage Timezone
              </dt>
              <dd className="mt-1 font-medium text-ink">UTC</dd>
            </div>
          </dl>
        </PanelBody>
      </Panel>
    </div>
  )
}
