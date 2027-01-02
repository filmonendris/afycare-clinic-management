import { PrismaClient } from '@prisma/client'
import type { SessionData } from 'express-session'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { INITIAL_ROLES, seedInitialRoles } from '../prisma/seed.js'
import { PrismaSessionStore } from '../src/shared/session/prismaSessionStore.js'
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

    it('PrismaSessionStore rejects expired session using MySQL UTC_TIMESTAMP(3) inside FOR UPDATE transaction', async () => {
      const sid = `test-db-exp-${Date.now()}`
      const shortIdleMs = 250
      const store = new PrismaSessionStore({
        prisma,
        idleTimeoutMs: shortIdleMs,
        absoluteTimeoutMs: 60_000,
      })

      const setAsync = (data: SessionData) =>
        new Promise<void>((resolve, reject) => {
          store.set(sid, data, (err) => (err ? reject(err) : resolve()))
        })
      const getAsync = () =>
        new Promise<SessionData | null | undefined>((resolve, reject) => {
          store.get(sid, (err, sess) => (err ? reject(err) : resolve(sess)))
        })

      try {
        await setAsync({
          cookie: {
            originalMaxAge: shortIdleMs,
            httpOnly: true,
            sameSite: 'lax',
            path: '/',
          } as SessionData['cookie'],
          csrfToken: 'initial-token',
        })
        const loaded = await getAsync()
        expect(loaded?.csrfToken).toBe('initial-token')

        // Wait past idle expiry on MySQL's real clock with no other operation deleting the row
        await new Promise((r) => setTimeout(r, 400))

        await setAsync({ ...loaded!, csrfToken: 'must-not-refresh' })
        const row = await prisma.session.findUnique({ where: { sid } })
        expect(row).toBeNull()
      } finally {
        await prisma.session.deleteMany({ where: { sid } })
      }
    })

    it('PrismaSessionStore serializes concurrent set() and destroy() on MySQL 8.0.46 in both orders', async () => {
      const store = new PrismaSessionStore({
        prisma,
        idleTimeoutMs: 30 * 60 * 1000,
        absoluteTimeoutMs: 8 * 60 * 60 * 1000,
      })

      const setAsync = (sid: string, data: SessionData) =>
        new Promise<void>((resolve, reject) => {
          store.set(sid, data, (err) => (err ? reject(err) : resolve()))
        })
      const getAsync = (sid: string) =>
        new Promise<SessionData | null | undefined>((resolve, reject) => {
          store.get(sid, (err, sess) => (err ? reject(err) : resolve(sess)))
        })
      const destroyAsync = (sid: string) =>
        new Promise<void>((resolve, reject) => {
          store.destroy(sid, (err) => (err ? reject(err) : resolve()))
        })

      const sidOrder1 = `test-db-order1-${Date.now()}`
      const sidOrder2 = `test-db-order2-${Date.now()}`

      try {
        // Order 1: destroy() acquires lock first, then set() runs
        await setAsync(sidOrder1, {
          cookie: { originalMaxAge: 1800000, httpOnly: true, sameSite: 'lax', path: '/' } as SessionData['cookie'],
          csrfToken: 'tok-1',
        })
        const loaded1 = await getAsync(sidOrder1)
        expect(loaded1).not.toBeNull()

        await destroyAsync(sidOrder1)
        await setAsync(sidOrder1, { ...loaded1!, csrfToken: 'after-destroy' })
        expect(await prisma.session.findUnique({ where: { sid: sidOrder1 } })).toBeNull()

        // Order 2: set() and destroy() execute concurrently against the same MySQL row
        await setAsync(sidOrder2, {
          cookie: { originalMaxAge: 1800000, httpOnly: true, sameSite: 'lax', path: '/' } as SessionData['cookie'],
          csrfToken: 'tok-2',
        })
        const loaded2 = await getAsync(sidOrder2)
        expect(loaded2).not.toBeNull()

        await Promise.all([
          setAsync(sidOrder2, { ...loaded2!, csrfToken: 'concurrent-update' }),
          destroyAsync(sidOrder2),
        ])
        // After logout + concurrent update both finish, session must be gone
        expect(await prisma.session.findUnique({ where: { sid: sidOrder2 } })).toBeNull()
      } finally {
        await prisma.session.deleteMany({
          where: { sid: { in: [sidOrder1, sidOrder2] } },
        })
      }
    })
  },
)
