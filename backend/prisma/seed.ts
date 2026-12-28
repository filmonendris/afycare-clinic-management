import { PrismaClient } from '@prisma/client'
import { loadLocalEnvFiles } from '../src/config/loadLocalEnv.js'

export interface InitialRoleDefinition {
  name: string
  description: string
}

export const INITIAL_ROLES: ReadonlyArray<InitialRoleDefinition> = [
  {
    name: 'SUPER_ADMIN',
    description:
      'Full system administration, staff account management, and audit oversight.',
  },
  {
    name: 'MANAGER',
    description:
      'Clinic operations oversight, staff coordination, and operational reporting.',
  },
  {
    name: 'RECEPTION',
    description:
      'Patient registration, search, appointments, walk-ins, and queue management.',
  },
  {
    name: 'DOCTOR',
    description:
      'Clinical consultations, clinician-entered diagnoses, treatment plans, and prescriptions.',
  },
  {
    name: 'NURSE',
    description: 'Nursing triage and patient vital signs recording.',
  },
  {
    name: 'CASHIER',
    description:
      'Invoicing, traceable payment collection, receipts, and daily financial summaries.',
  },
]

/**
 * Idempotently seeds the initial clinic roles.
 * Does not create default administrators, fake patients, or clinical records.
 */
export async function seedInitialRoles(prisma: PrismaClient): Promise<number> {
  for (const role of INITIAL_ROLES) {
    await prisma.role.upsert({
      where: { name: role.name },
      update: { description: role.description },
      create: {
        name: role.name,
        description: role.description,
      },
    })
  }
  return INITIAL_ROLES.length
}

async function main(): Promise<void> {
  loadLocalEnvFiles()
  const prisma = new PrismaClient()
  try {
    const count = await seedInitialRoles(prisma)
    console.info(`Seeded ${count} initial clinic roles.`)
  } finally {
    await prisma.$disconnect()
  }
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  (process.argv[1].endsWith('seed.ts') || process.argv[1].endsWith('seed.js'))

if (isDirectExecution) {
  main().catch((error: unknown) => {
    console.error(
      'Database seed failed:',
      error instanceof Error ? error.message : 'Unknown error',
    )
    process.exit(1)
  })
}
