import {
  Activity,
  ClipboardList,
  CreditCard,
  ShieldCheck,
  Stethoscope,
  Users,
} from 'lucide-react'
import { createBrowserRouter } from 'react-router'
import { ModulePlaceholderPage } from '../features/foundation/ModulePlaceholderPage.tsx'
import { NotFoundPage } from '../features/foundation/NotFoundPage.tsx'
import { OverviewPage } from '../features/foundation/OverviewPage.tsx'
import { AppShell } from './AppShell.tsx'

export const routes = [
  {
    path: '/',
    element: <AppShell />,
    children: [
      { index: true, element: <OverviewPage /> },
      {
        path: 'reception',
        element: (
          <ModulePlaceholderPage
            title="Reception"
            description="Patient registration, search, appointments, walk-ins, and queue management."
            plannedPhase="Planned — after domain schema review"
            icon={Users}
          />
        ),
      },
      {
        path: 'nursing',
        element: (
          <ModulePlaceholderPage
            title="Nursing & Triage"
            description="Vital signs and triage intake prior to doctor consultation."
            plannedPhase="Planned — after domain schema review"
            icon={Activity}
          />
        ),
      },
      {
        path: 'consultations',
        element: (
          <ModulePlaceholderPage
            title="Consultation"
            description="Clinician notes, diagnoses, treatment plans, and prescriptions."
            plannedPhase="Planned — after domain schema review"
            icon={Stethoscope}
          />
        ),
      },
      {
        path: 'cashier',
        element: (
          <ModulePlaceholderPage
            title="Cashier & Billing"
            description="Invoices, traceable payments, voids/reversals, receipts, and daily reports."
            plannedPhase="Planned — after domain schema review"
            icon={CreditCard}
          />
        ),
      },
      {
        path: 'staff',
        element: (
          <ModulePlaceholderPage
            title="Staff & Roles"
            description="Individual staff accounts, multi-role assignments, and account deactivation."
            plannedPhase="Scheduled — Step 4"
            icon={ShieldCheck}
          />
        ),
      },
      {
        path: 'audit',
        element: (
          <ModulePlaceholderPage
            title="Audit Log"
            description="Append-only security and record-change audit trail."
            plannedPhase="Scheduled — Step 4"
            icon={ClipboardList}
          />
        ),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]

export const router = createBrowserRouter(routes)
