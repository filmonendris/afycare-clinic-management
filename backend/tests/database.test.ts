import { PrismaClient } from '@prisma/client'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { INITIAL_ROLES, seedInitialRoles } from '../prisma/seed.js'
import {
  assertSafeTestDatabase,
  loadLocalEnvFiles,
} from './helpers/testDbConfig.js'

loadLocalEnvFiles()

const testDatabaseUrl = process.env.TEST_DATABASE_URL?.trim()
const requireDbTests = process.env.REQUIRE_DB_TESTS === '1'

if (!testDatabaseUrl && !requireDbTests) {
  console.warn(
    '[database.test.ts] Skipping database integration tests: TEST_DATABASE_URL is not configured.',
  )
}

describe.runIf(Boolean(testDatabaseUrl) || requireDbTests)(
  'Database foundation (afyacare_test)',
  () => {
    let prisma: PrismaClient

    beforeAll(async () => {
      if (!testDatabaseUrl) {
        throw new Error(
          'TEST_DATABASE_URL is required when running database integration tests.',
        )
      }
      assertSafeTestDatabase(testDatabaseUrl)
      prisma = new PrismaClient({
        datasources: {
          db: { url: testDatabaseUrl },
        },
      })
      await prisma.$connect()
    })

    afterAll(async () => {
      if (prisma) {
        await prisma.$disconnect()
      }
    })

    it('connects to afyacare_test and verifies expected tables exist', async () => {
      const rows = await prisma.$queryRaw<Array<{ TABLE_NAME: string }>>`
        SELECT TABLE_NAME
        FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = 'afyacare_test'
      `
      const tableNames = rows.map((r) => r.TABLE_NAME)
      expect(tableNames).toEqual(
        expect.arrayContaining([
          'roles',
          'users',
          'user_roles',
          'sessions',
          'audit_logs',
          '_prisma_migrations',
        ]),
      )
    })

    it('seeds initial roles idempotently without creating duplicates', async () => {
      await seedInitialRoles(prisma)
      await seedInitialRoles(prisma)

      const roles = await prisma.role.findMany({ orderBy: { name: 'asc' } })
      const names = roles.map((r) => r.name)
      for (const expected of INITIAL_ROLES) {
        expect(names.filter((n) => n === expected.name)).toHaveLength(1)
      }
    })

    it('enforces unique user-role assignments and foreign key constraints', async () => {
      const role = await prisma.role.findUniqueOrThrow({
        where: { name: 'RECEPTION' },
      })

      const testUser = await prisma.user.create({
        data: {
          username: `test_staff_${Date.now()}`,
          passwordHash: 'scrypt:test-placeholder-hash',
          fullName: 'Test Receptionist',
          isActive: true,
        },
      })

      try {
        await prisma.userRole.create({
          data: { userId: testUser.id, roleId: role.id },
        })

        // Duplicate (userId, roleId) must fail unique constraint
        await expect(
          prisma.userRole.create({
            data: { userId: testUser.id, roleId: role.id },
          }),
        ).rejects.toThrow()

        // Deleting a role that is still assigned must fail (onDelete: Restrict)
        await expect(
          prisma.role.delete({ where: { id: role.id } }),
        ).rejects.toThrow()
      } finally {
        await prisma.user.delete({ where: { id: testUser.id } })
      }
    })

    it('verifies expected indexes exist on sessions and audit_logs', async () => {
      const indexes = await prisma.$queryRaw<
        Array<{ TABLE_NAME: string; COLUMN_NAME: string }>
      >`
        SELECT TABLE_NAME, COLUMN_NAME
        FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = 'afyacare_test'
          AND TABLE_NAME IN ('sessions', 'audit_logs', 'user_roles', 'users')
      `

      const hasIndex = (table: string, col: string) =>
        indexes.some((i) => i.TABLE_NAME === table && i.COLUMN_NAME === col)

      expect(hasIndex('sessions', 'expiresAt')).toBe(true)
      expect(hasIndex('sessions', 'userId')).toBe(true)
      expect(hasIndex('audit_logs', 'actorUserId')).toBe(true)
      expect(hasIndex('audit_logs', 'entityType')).toBe(true)
      expect(hasIndex('audit_logs', 'action')).toBe(true)
      expect(hasIndex('audit_logs', 'requestId')).toBe(true)
      expect(hasIndex('audit_logs', 'createdAt')).toBe(true)
      expect(hasIndex('user_roles', 'roleId')).toBe(true)
      expect(hasIndex('users', 'isActive')).toBe(true)
    })

    it('deletes associated sessions when a user is deleted (ON DELETE CASCADE)', async () => {
      const testUser = await prisma.user.create({
        data: {
          username: `test_session_user_${Date.now()}`,
          passwordHash: 'scrypt:test-placeholder-hash',
          fullName: 'Test Session User',
          isActive: true,
        },
      })

      const sid = `test-sid-${Date.now()}`
      let userDeleted = false

      try {
        await prisma.session.create({
          data: {
            sid,
            userId: testUser.id,
            data: JSON.stringify({ test: true }),
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
          },
        })

        const beforeDelete = await prisma.session.findUnique({ where: { sid } })
        expect(beforeDelete?.userId).toBe(testUser.id)

        await prisma.user.delete({ where: { id: testUser.id } })
        userDeleted = true

        const afterDelete = await prisma.session.findUnique({ where: { sid } })
        expect(afterDelete).toBeNull()
      } finally {
        await prisma.session.deleteMany({ where: { sid } })
        if (!userDeleted) {
          await prisma.user.deleteMany({ where: { id: testUser.id } })
        }
      }
    })

    it('preserves audit logs and sets actorUserId to NULL when a user is deleted (ON DELETE SET NULL)', async () => {
      const testUser = await prisma.user.create({
        data: {
          username: `test_audit_user_${Date.now()}`,
          passwordHash: 'scrypt:test-placeholder-hash',
          fullName: 'Test Audit User',
          isActive: true,
        },
      })

      const requestId = `test-req-${Date.now()}`
      let auditLogId: string | undefined
      let userDeleted = false

      try {
        const auditLog = await prisma.auditLog.create({
          data: {
            actorUserId: testUser.id,
            action: 'TEST_USER_EVENT',
            entityType: 'User',
            entityId: testUser.id,
            requestId,
            metadata: { synthetic: true },
          },
        })
        auditLogId = auditLog.id

        await prisma.user.delete({ where: { id: testUser.id } })
        userDeleted = true

        const preserved = await prisma.auditLog.findUnique({
          where: { id: auditLogId },
        })
        expect(preserved).not.toBeNull()
        expect(preserved?.actorUserId).toBeNull()
        expect(preserved?.action).toBe('TEST_USER_EVENT')
        expect(preserved?.requestId).toBe(requestId)
      } finally {
        if (auditLogId) {
          await prisma.auditLog.deleteMany({ where: { id: auditLogId } })
        }
        if (!userDeleted) {
          await prisma.user.deleteMany({ where: { id: testUser.id } })
        }
      }
    })
  },
)
