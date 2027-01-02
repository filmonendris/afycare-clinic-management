import type { PrismaClient } from '@prisma/client'
import type { SessionData } from 'express-session'
import { describe, expect, it, vi } from 'vitest'
import {
  computeSessionExpiry,
  parseSessionData,
  PrismaSessionStore,
} from '../src/shared/session/prismaSessionStore.js'

interface StoredRow {
  sid: string
  userId: string | null
  data: string
  expiresAt: Date
}

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

interface SessionWhere {
  sid?: string
  userId?: string
  data?: string
  expiresAt?: Date | { gt?: Date; lte?: Date }
}

function matchesWhere(row: StoredRow, where: SessionWhere): boolean {
  if (where.sid !== undefined && row.sid !== where.sid) {
    return false
  }
  if (where.userId !== undefined && row.userId !== where.userId) {
    return false
  }
  if (where.data !== undefined && row.data !== where.data) {
    return false
  }
  if (where.expiresAt instanceof Date) {
    if (row.expiresAt.getTime() !== where.expiresAt.getTime()) {
      return false
    }
  } else if (where.expiresAt) {
    if (
      where.expiresAt.gt &&
      !(row.expiresAt.getTime() > where.expiresAt.gt.getTime())
    ) {
      return false
    }
    if (
      where.expiresAt.lte &&
      !(row.expiresAt.getTime() <= where.expiresAt.lte.getTime())
    ) {
      return false
    }
  }
  return true
}

function createFakePrisma(
  initialRows: StoredRow[] = [],
  options: { getNowMs?: () => number } = {},
) {
  const rows = new Map<string, StoredRow>()
  for (const row of initialRows) {
    rows.set(row.sid, row)
  }
  const getNowMs = options.getNowMs ?? (() => Date.now())

  const session = {
    findUnique: vi.fn(async ({ where }: { where: { sid: string } }) => {
      return rows.get(where.sid) ?? null
    }),
    create: vi.fn(async ({ data }: { data: StoredRow }) => {
      if (rows.has(data.sid)) {
        throw new Error('Unique constraint violation (P2002)')
      }
      rows.set(data.sid, data)
      return data
    }),
    update: vi.fn(
      async ({
        where,
        data,
      }: {
        where: { sid: string }
        data: Partial<StoredRow>
      }) => {
        const current = rows.get(where.sid)
        if (!current) {
          throw new Error('Record not found (P2025)')
        }
        const next: StoredRow = { ...current, ...data }
        rows.set(where.sid, next)
        return next
      },
    ),
    deleteMany: vi.fn(async ({ where }: { where: SessionWhere }) => {
      let count = 0
      for (const [sid, row] of rows.entries()) {
        if (matchesWhere(row, where)) {
          rows.delete(sid)
          count += 1
        }
      }
      return { count }
    }),
  }

  const $queryRaw = vi.fn(
    async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.join('?').toUpperCase()
      if (sql.includes('UTC_TIMESTAMP')) {
        return [{ dbNow: new Date(getNowMs()) }]
      }
      if (sql.includes('FOR UPDATE')) {
        const sid = values[0]
        if (typeof sid !== 'string') {
          return []
        }
        const row = rows.get(sid)
        return row ? [{ sid: row.sid, data: row.data, expiresAt: row.expiresAt }] : []
      }
      return []
    },
  )

  const $transaction = vi.fn(
    async <T>(fn: (tx: { session: typeof session; $queryRaw: typeof $queryRaw }) => Promise<T>) => {
      return fn({ session, $queryRaw })
    },
  )

  return {
    prisma: { session, $queryRaw, $transaction } as unknown as PrismaClient,
    rows,
    session,
    $queryRaw,
    $transaction,
  }
}

function makeCookie(): SessionData['cookie'] {
  return { originalMaxAge: 30 * 60 * 1000 } as SessionData['cookie']
}

function getAsync(store: PrismaSessionStore, sid: string) {
  return new Promise<SessionData | null | undefined>((resolve, reject) => {
    store.get(sid, (err, sess) => {
      if (err) {
        reject(err)
        return
      }
      resolve(sess)
    })
  })
}

function setAsync(
  store: PrismaSessionStore,
  sid: string,
  sess: SessionData,
) {
  return new Promise<void>((resolve, reject) => {
    store.set(sid, sess, (err) => {
      if (err) {
        reject(err)
        return
      }
      resolve()
    })
  })
}

function touchAsync(
  store: PrismaSessionStore,
  sid: string,
  sess: SessionData,
) {
  return new Promise<void>((resolve, reject) => {
    store.touch(sid, sess, (err) => {
      if (err) {
        reject(err)
        return
      }
      resolve()
    })
  })
}

function destroyAsync(store: PrismaSessionStore, sid: string) {
  return new Promise<void>((resolve, reject) => {
    store.destroy(sid, (err) => {
      if (err) {
        reject(err)
        return
      }
      resolve()
    })
  })
}

describe('PrismaSessionStore', () => {
  const IDLE_MS = 30 * 60 * 1000
  const ABSOLUTE_MS = 8 * 60 * 60 * 1000

  it('creates, retrieves, updates, and destroys a session', async () => {
    const nowMs = Date.parse('2026-12-28T08:00:00.000Z')
    const { prisma, rows } = createFakePrisma([], { getNowMs: () => nowMs })
    const store = new PrismaSessionStore({
      prisma,
      idleTimeoutMs: IDLE_MS,
      absoluteTimeoutMs: ABSOLUTE_MS,
      now: () => nowMs,
    })

    const initial: SessionData = {
      cookie: makeCookie(),
      userId: 'user-1',
      csrfToken: 'tok-1',
    }
    await setAsync(store, 'sid-1', initial)
    expect(rows.has('sid-1')).toBe(true)

    const loaded = await getAsync(store, 'sid-1')
    expect(loaded?.userId).toBe('user-1')
    expect(loaded?.csrfToken).toBe('tok-1')

    await setAsync(store, 'sid-1', { ...loaded!, csrfToken: 'tok-2' })
    const updated = await getAsync(store, 'sid-1')
    expect(updated?.csrfToken).toBe('tok-2')

    await destroyAsync(store, 'sid-1')
    expect(await getAsync(store, 'sid-1')).toBeNull()
  })

  it('returns null safely for a missing session', async () => {
    const { prisma } = createFakePrisma()
    const store = new PrismaSessionStore({
      prisma,
      idleTimeoutMs: IDLE_MS,
      absoluteTimeoutMs: ABSOLUTE_MS,
    })

    await expect(getAsync(store, 'missing-sid')).resolves.toBeNull()
  })

  it('rejects and removes an idle-expired session', async () => {
    let nowMs = Date.parse('2026-12-28T08:00:00.000Z')
    const { prisma, rows } = createFakePrisma([], { getNowMs: () => nowMs })
    const store = new PrismaSessionStore({
      prisma,
      idleTimeoutMs: IDLE_MS,
      absoluteTimeoutMs: ABSOLUTE_MS,
      now: () => nowMs,
    })

    await setAsync(store, 'sid-idle', {
      cookie: makeCookie(),
      userId: 'user-1',
    })

    nowMs += IDLE_MS + 1000
    await expect(getAsync(store, 'sid-idle')).resolves.toBeNull()
    expect(rows.has('sid-idle')).toBe(false)
  })

  it('touches idle expiration but never extends past absolute lifetime', async () => {
    const startMs = Date.parse('2026-12-28T08:00:00.000Z')
    let nowMs = startMs
    const { prisma, rows } = createFakePrisma([], { getNowMs: () => nowMs })
    const store = new PrismaSessionStore({
      prisma,
      idleTimeoutMs: IDLE_MS,
      absoluteTimeoutMs: ABSOLUTE_MS,
      now: () => nowMs,
    })

    const sess: SessionData = { cookie: makeCookie(), userId: 'user-1' }
    await setAsync(store, 'sid-abs', sess)

    for (
      let elapsed = 20 * 60 * 1000;
      elapsed < ABSOLUTE_MS;
      elapsed += 20 * 60 * 1000
    ) {
      nowMs = startMs + elapsed
      await touchAsync(store, 'sid-abs', sess)
      expect(rows.has('sid-abs')).toBe(true)
      const expected = Math.min(nowMs + IDLE_MS, startMs + ABSOLUTE_MS)
      expect(rows.get('sid-abs')?.expiresAt.getTime()).toBe(expected)
    }

    nowMs = startMs + (ABSOLUTE_MS - 10 * 60 * 1000)
    await touchAsync(store, 'sid-abs', sess)
    expect(rows.get('sid-abs')?.expiresAt.getTime()).toBe(startMs + ABSOLUTE_MS)

    nowMs = startMs + ABSOLUTE_MS + 1
    await expect(getAsync(store, 'sid-abs')).resolves.toBeNull()
    expect(rows.has('sid-abs')).toBe(false)
  })

  it('revokes all sessions for a given userId', async () => {
    const { prisma, rows } = createFakePrisma()
    const store = new PrismaSessionStore({
      prisma,
      idleTimeoutMs: IDLE_MS,
      absoluteTimeoutMs: ABSOLUTE_MS,
    })

    await setAsync(store, 's1', { cookie: makeCookie(), userId: 'u1' })
    await setAsync(store, 's2', { cookie: makeCookie(), userId: 'u1' })
    await setAsync(store, 's3', { cookie: makeCookie(), userId: 'u2' })

    const count = await store.revokeUserSessions('u1')
    expect(count).toBe(2)
    expect(rows.has('s1')).toBe(false)
    expect(rows.has('s2')).toBe(false)
    expect(rows.has('s3')).toBe(true)
  })

  it('sanitizes database failures so credentials or session data never leak', async () => {
    const secret = 'mysql://admin:SuperSecret@127.0.0.1/afyacare_dev'
    const failingPrisma = {
      session: {
        findUnique: vi.fn().mockRejectedValue(new Error(secret)),
        create: vi.fn().mockRejectedValue(new Error(secret)),
        update: vi.fn().mockRejectedValue(new Error(secret)),
        deleteMany: vi.fn().mockRejectedValue(new Error(secret)),
      },
      $queryRaw: vi.fn().mockRejectedValue(new Error(secret)),
      $transaction: vi.fn().mockRejectedValue(new Error(secret)),
    } as unknown as PrismaClient

    const store = new PrismaSessionStore({
      prisma: failingPrisma,
      idleTimeoutMs: IDLE_MS,
      absoluteTimeoutMs: ABSOLUTE_MS,
    })

    await expect(getAsync(store, 'sid-x')).rejects.toThrow(
      'Session store operation failed.',
    )
    await expect(
      setAsync(store, 'sid-x', { cookie: makeCookie() }),
    ).rejects.toThrow('Session store operation failed.')
    await expect(
      setAsync(store, 'sid-x', {
        cookie: makeCookie(),
        createdAtMs: 1000,
        absoluteExpiresAtMs: 2000,
      }),
    ).rejects.toThrow('Session store operation failed.')
    await expect(
      touchAsync(store, 'sid-x', { cookie: makeCookie() }),
    ).rejects.toThrow('Session store operation failed.')
    await expect(destroyAsync(store, 'sid-x')).rejects.toThrow(
      'Session store operation failed.',
    )
  })

  it('computeSessionExpiry never allows caller timestamps to exceed absolute limit', () => {
    const nowMs = Date.parse('2026-12-28T08:00:00.000Z')
    const result = computeSessionExpiry({
      sessionData: {
        cookie: makeCookie(),
        createdAtMs: nowMs,
        absoluteExpiresAtMs: nowMs + ABSOLUTE_MS * 10,
      },
      nowMs,
      idleTimeoutMs: IDLE_MS,
      absoluteTimeoutMs: ABSOLUTE_MS,
    })

    expect(result.absoluteExpiresAtMs).toBe(nowMs + ABSOLUTE_MS)
  })

  it('repeated set() updates preserve original createdAtMs and absoluteExpiresAtMs', async () => {
    const startMs = Date.parse('2026-12-28T08:00:00.000Z')
    const expectedAbsoluteMs = startMs + ABSOLUTE_MS
    let nowMs = startMs
    const { prisma, rows } = createFakePrisma([], { getNowMs: () => nowMs })
    const store = new PrismaSessionStore({
      prisma,
      idleTimeoutMs: IDLE_MS,
      absoluteTimeoutMs: ABSOLUTE_MS,
      now: () => nowMs,
    })

    await setAsync(store, 'sid-repeat', {
      cookie: makeCookie(),
      userId: 'user-1',
      csrfToken: 'tok-0',
    })

    for (let i = 1; i <= 5; i += 1) {
      nowMs = startMs + i * 20 * 60 * 1000
      await setAsync(store, 'sid-repeat', {
        cookie: makeCookie(),
        userId: 'user-1',
        csrfToken: `tok-${i}`,
        createdAtMs: nowMs,
        absoluteExpiresAtMs: nowMs + ABSOLUTE_MS,
      })

      const stored = await getAsync(store, 'sid-repeat')
      expect(stored?.createdAtMs).toBe(startMs)
      expect(stored?.absoluteExpiresAtMs).toBe(expectedAbsoluteMs)
      expect(rows.get('sid-repeat')?.expiresAt.getTime()).toBe(
        Math.min(nowMs + IDLE_MS, expectedAbsoluteMs),
      )
    }
  })

  it('does not resurrect an idle-expired session on set()', async () => {
    const startMs = Date.parse('2026-12-28T08:00:00.000Z')
    let nowMs = startMs
    const { prisma, rows } = createFakePrisma([], { getNowMs: () => nowMs })
    const store = new PrismaSessionStore({
      prisma,
      idleTimeoutMs: IDLE_MS,
      absoluteTimeoutMs: ABSOLUTE_MS,
      now: () => nowMs,
    })

    await setAsync(store, 'sid-exp', {
      cookie: makeCookie(),
      userId: 'user-1',
    })
    const loaded = await getAsync(store, 'sid-exp')

    nowMs = startMs + IDLE_MS + 1000
    await setAsync(store, 'sid-exp', {
      ...loaded!,
      csrfToken: 'should-not-resurrect',
    })

    expect(rows.has('sid-exp')).toBe(false)
    await expect(getAsync(store, 'sid-exp')).resolves.toBeNull()
  })

  it('parseSessionData rejects malformed JSON, non-objects, and invalid cookie/metadata shapes', () => {
    expect(parseSessionData('{broken-json')).toBeNull()
    expect(parseSessionData('null')).toBeNull()
    expect(parseSessionData('[]')).toBeNull()
    expect(parseSessionData('"string"')).toBeNull()
    expect(parseSessionData('{}')).toBeNull()
    expect(parseSessionData('{"cookie":null}')).toBeNull()
    expect(parseSessionData('{"cookie":[]}')).toBeNull()
    expect(parseSessionData('{"cookie":{"httpOnly":"yes"}}')).toBeNull()
    expect(parseSessionData('{"cookie":{"sameSite":"invalid"}}')).toBeNull()
    expect(parseSessionData('{"cookie":{},"createdAtMs":"bad"}')).toBeNull()
    expect(
      parseSessionData('{"cookie":{},"absoluteExpiresAtMs":null}'),
    ).toBeNull()
    expect(parseSessionData('{"cookie":{},"userId":123}')).toBeNull()
    expect(parseSessionData('{"cookie":{},"csrfToken":false}')).toBeNull()

    const valid = parseSessionData(
      JSON.stringify({
        cookie: {
          originalMaxAge: 1800000,
          httpOnly: true,
          sameSite: 'lax',
          path: '/',
        },
        userId: 'u1',
        createdAtMs: 1000,
        absoluteExpiresAtMs: 2000,
      }),
    )
    expect(valid?.userId).toBe('u1')
  })

  it('stale-time race: set() re-checks DB clock after lock and deletes expired session without another op deleting it', async () => {
    const startMs = Date.parse('2026-12-28T08:00:00.000Z')
    let dbNowMs = startMs
    const { prisma, rows, $queryRaw } = createFakePrisma([], {
      getNowMs: () => dbNowMs,
    })
    const store = new PrismaSessionStore({
      prisma,
      idleTimeoutMs: IDLE_MS,
      absoluteTimeoutMs: ABSOLUTE_MS,
      now: () => startMs,
    })

    await setAsync(store, 'sid-stale-clock', {
      cookie: makeCookie(),
      userId: 'user-1',
    })
    const loaded = await getAsync(store, 'sid-stale-clock')

    const lockAcquired = createDeferred<void>()
    const releaseClock = createDeferred<void>()
    const originalQueryRaw = $queryRaw.getMockImplementation()!
    $queryRaw.mockImplementationOnce(async (strings, ...values) => {
      const result = await originalQueryRaw(strings, ...values)
      lockAcquired.resolve()
      await releaseClock.promise
      return result
    })

    const inflightSet = setAsync(store, 'sid-stale-clock', {
      ...loaded!,
      csrfToken: 'should-not-refresh',
    })
    await lockAcquired.promise

    // Idle timeout expires on the DB clock while NO other operation deletes the row
    dbNowMs = startMs + IDLE_MS + 1000
    releaseClock.resolve()
    await inflightSet

    expect(rows.has('sid-stale-clock')).toBe(false)
  })

  it('malformed-row cleanup does not delete a concurrently repaired row', async () => {
    const nowMs = Date.parse('2026-12-28T08:00:00.000Z')
    const malformedData = '{not-valid-json'
    const repairedData = JSON.stringify({
      cookie: { originalMaxAge: IDLE_MS, httpOnly: true, sameSite: 'lax', path: '/' },
      userId: 'user-repaired',
      createdAtMs: nowMs,
      absoluteExpiresAtMs: nowMs + ABSOLUTE_MS,
    })
    const { prisma, rows, session } = createFakePrisma(
      [
        {
          sid: 'sid-repair',
          userId: 'user-repaired',
          data: malformedData,
          expiresAt: new Date(nowMs + IDLE_MS),
        },
      ],
      { getNowMs: () => nowMs },
    )
    const store = new PrismaSessionStore({
      prisma,
      idleTimeoutMs: IDLE_MS,
      absoluteTimeoutMs: ABSOLUTE_MS,
      now: () => nowMs,
    })

    const readEntered = createDeferred<void>()
    const releaseDelete = createDeferred<void>()
    const originalFindUnique = session.findUnique.getMockImplementation()!
    session.findUnique.mockImplementationOnce(async (args) => {
      const row = await originalFindUnique(args)
      readEntered.resolve()
      await releaseDelete.promise
      return row
    })

    const getPromise = getAsync(store, 'sid-repair')
    await readEntered.promise

    // Concurrent repair replaces malformed JSON with valid session data
    rows.set('sid-repair', {
      sid: 'sid-repair',
      userId: 'user-repaired',
      data: repairedData,
      expiresAt: new Date(nowMs + IDLE_MS),
    })

    releaseDelete.resolve()
    await expect(getPromise).resolves.toBeNull()

    // Because deleteMany matched original malformed data, repaired row survives
    expect(rows.get('sid-repair')?.data).toBe(repairedData)
  })

  it('Race A: set() after destroy() does not resurrect a logged-out session', async () => {
    const startMs = Date.parse('2026-12-28T08:00:00.000Z')
    const { prisma, rows } = createFakePrisma([], { getNowMs: () => startMs })
    const store = new PrismaSessionStore({
      prisma,
      idleTimeoutMs: IDLE_MS,
      absoluteTimeoutMs: ABSOLUTE_MS,
      now: () => startMs,
    })

    await setAsync(store, 'sid-race-a', {
      cookie: makeCookie(),
      userId: 'user-1',
    })
    const loaded = await getAsync(store, 'sid-race-a')

    await destroyAsync(store, 'sid-race-a')
    expect(rows.has('sid-race-a')).toBe(false)

    await setAsync(store, 'sid-race-a', {
      ...loaded!,
      csrfToken: 'late-write',
    })
    expect(rows.has('sid-race-a')).toBe(false)
  })

  it('Race B: set() does not resurrect a session deleted by expiration cleanup', async () => {
    const startMs = Date.parse('2026-12-28T08:00:00.000Z')
    let nowMs = startMs
    const { prisma, rows } = createFakePrisma([], { getNowMs: () => nowMs })
    const store = new PrismaSessionStore({
      prisma,
      idleTimeoutMs: IDLE_MS,
      absoluteTimeoutMs: ABSOLUTE_MS,
      now: () => nowMs,
    })

    await setAsync(store, 'sid-race-b', {
      cookie: makeCookie(),
      userId: 'user-1',
    })
    const loaded = await getAsync(store, 'sid-race-b')

    nowMs = startMs + IDLE_MS + 1000
    await expect(getAsync(store, 'sid-race-b')).resolves.toBeNull()
    expect(rows.has('sid-race-b')).toBe(false)

    await setAsync(store, 'sid-race-b', {
      ...loaded!,
      csrfToken: 'stale-update',
    })
    expect(rows.has('sid-race-b')).toBe(false)
  })

  it('Race C: set() refuses to recreate a previously persisted session after destroy()', async () => {
    const startMs = Date.parse('2026-12-28T08:00:00.000Z')
    const { prisma, rows } = createFakePrisma([], { getNowMs: () => startMs })
    const store = new PrismaSessionStore({
      prisma,
      idleTimeoutMs: IDLE_MS,
      absoluteTimeoutMs: ABSOLUTE_MS,
      now: () => startMs,
    })

    await setAsync(store, 'sid-race-c', {
      cookie: makeCookie(),
      userId: 'user-1',
    })
    const loaded = await getAsync(store, 'sid-race-c')
    expect(loaded?.createdAtMs).toBe(startMs)

    await destroyAsync(store, 'sid-race-c')
    expect(rows.has('sid-race-c')).toBe(false)

    await setAsync(store, 'sid-race-c', {
      ...loaded!,
      csrfToken: 'must-not-recreate',
    })
    expect(rows.has('sid-race-c')).toBe(false)
  })

  it('Race D: touch() completes cleanly without resurrecting when destroyed', async () => {
    const startMs = Date.parse('2026-12-28T08:00:00.000Z')
    const { prisma, rows } = createFakePrisma([], { getNowMs: () => startMs })
    const store = new PrismaSessionStore({
      prisma,
      idleTimeoutMs: IDLE_MS,
      absoluteTimeoutMs: ABSOLUTE_MS,
      now: () => startMs,
    })

    const sess: SessionData = { cookie: makeCookie(), userId: 'user-1' }
    await setAsync(store, 'sid-race-d', sess)
    await destroyAsync(store, 'sid-race-d')

    await expect(touchAsync(store, 'sid-race-d', sess)).resolves.toBeUndefined()
    expect(rows.has('sid-race-d')).toBe(false)
  })
})
