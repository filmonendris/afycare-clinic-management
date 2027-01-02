import type { PrismaClient } from '@prisma/client'
import session from 'express-session'
import type { SessionData } from 'express-session'

export interface PrismaSessionStoreOptions {
  prisma: PrismaClient
  idleTimeoutMs: number
  absoluteTimeoutMs: number
  now?: () => number
}

interface LockedSessionRow {
  sid: string
  data: string
  expiresAt: Date
}

interface DbClockRow {
  dbNow: Date
}

const DEFAULT_STORE_ERROR = 'Session store operation failed.'

function toSafeError(): Error {
  return new Error(DEFAULT_STORE_ERROR)
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isValidCookieObject(value: unknown): boolean {
  if (!isPlainObject(value)) {
    return false
  }
  if (
    value.originalMaxAge !== undefined &&
    value.originalMaxAge !== null &&
    (typeof value.originalMaxAge !== 'number' ||
      !Number.isFinite(value.originalMaxAge))
  ) {
    return false
  }
  if (
    value.expires !== undefined &&
    value.expires !== null &&
    typeof value.expires !== 'string'
  ) {
    return false
  }
  if (value.httpOnly !== undefined && typeof value.httpOnly !== 'boolean') {
    return false
  }
  if (value.secure !== undefined && typeof value.secure !== 'boolean') {
    return false
  }
  if (value.path !== undefined && typeof value.path !== 'string') {
    return false
  }
  if (
    value.sameSite !== undefined &&
    value.sameSite !== true &&
    value.sameSite !== false &&
    value.sameSite !== 'lax' &&
    value.sameSite !== 'strict' &&
    value.sameSite !== 'none'
  ) {
    return false
  }
  return true
}

/**
 * Safely parses and validates stored session JSON without throwing or exposing
 * stored session contents in error messages.
 */
export function parseSessionData(raw: string): SessionData | null {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isPlainObject(parsed)) {
      return null
    }
    if (!isValidCookieObject(parsed.cookie)) {
      return null
    }
    if (
      parsed.createdAtMs !== undefined &&
      (typeof parsed.createdAtMs !== 'number' ||
        !Number.isFinite(parsed.createdAtMs))
    ) {
      return null
    }
    if (
      parsed.absoluteExpiresAtMs !== undefined &&
      (typeof parsed.absoluteExpiresAtMs !== 'number' ||
        !Number.isFinite(parsed.absoluteExpiresAtMs))
    ) {
      return null
    }
    if (parsed.userId !== undefined && typeof parsed.userId !== 'string') {
      return null
    }
    if (
      parsed.csrfToken !== undefined &&
      typeof parsed.csrfToken !== 'string'
    ) {
      return null
    }
    return parsed as unknown as SessionData
  } catch {
    return null
  }
}

function parseDbTimestampMs(value: unknown): number {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.getTime()
  }
  throw toSafeError()
}

function parseLockedRow(row: unknown): LockedSessionRow {
  if (
    !isPlainObject(row) ||
    typeof row.sid !== 'string' ||
    typeof row.data !== 'string' ||
    !(row.expiresAt instanceof Date) ||
    Number.isNaN(row.expiresAt.getTime())
  ) {
    throw toSafeError()
  }
  return {
    sid: row.sid,
    data: row.data,
    expiresAt: row.expiresAt,
  }
}

/**
 * Computes idle + absolute expiration boundaries for a session.
 * Never extends `absoluteExpiresAtMs` once set on the session.
 */
export function computeSessionExpiry(params: {
  existingAbsoluteExpiresAtMs?: number | undefined
  sessionData: SessionData
  nowMs: number
  idleTimeoutMs: number
  absoluteTimeoutMs: number
}): {
  createdAtMs: number
  absoluteExpiresAtMs: number
  expiresAt: Date
} {
  const createdAtMs =
    typeof params.sessionData.createdAtMs === 'number' &&
    Number.isFinite(params.sessionData.createdAtMs)
      ? params.sessionData.createdAtMs
      : params.nowMs

  const candidateAbsolute =
    typeof params.existingAbsoluteExpiresAtMs === 'number' &&
    Number.isFinite(params.existingAbsoluteExpiresAtMs)
      ? params.existingAbsoluteExpiresAtMs
      : typeof params.sessionData.absoluteExpiresAtMs === 'number' &&
          Number.isFinite(params.sessionData.absoluteExpiresAtMs)
        ? params.sessionData.absoluteExpiresAtMs
        : createdAtMs + params.absoluteTimeoutMs

  // Never allow a caller-supplied timestamp to extend past createdAtMs + absoluteTimeoutMs.
  const absoluteExpiresAtMs = Math.min(
    candidateAbsolute,
    createdAtMs + params.absoluteTimeoutMs,
  )

  const idleExpiresAtMs = params.nowMs + params.idleTimeoutMs
  const effectiveExpiresAtMs = Math.min(idleExpiresAtMs, absoluteExpiresAtMs)

  return {
    createdAtMs,
    absoluteExpiresAtMs,
    expiresAt: new Date(effectiveExpiresAtMs),
  }
}

function hasPersistenceMetadata(sessionData: SessionData): boolean {
  return (
    sessionData.createdAtMs !== undefined ||
    sessionData.absoluteExpiresAtMs !== undefined
  )
}

/**
 * Custom express-session Store backed by the existing Prisma `Session` model.
 *
 * Concurrency & expiration design:
 * - Existing-session paths in `set()` and `touch()` execute inside an
 *   interactive Prisma transaction.
 * - First statement acquires an InnoDB exclusive row lock (`SELECT ... FOR UPDATE`).
 * - Second statement samples MySQL's clock (`SELECT UTC_TIMESTAMP(3) AS dbNow`)
 *   AFTER the lock is acquired, so any lock-wait duration is reflected.
 * - Expiration checks and updates run while holding the exclusive row lock,
 *   serializing cleanly with competing `destroy()`, `set()`, and `touch()`.
 * - Malformed-row cleanup matches both `sid` and the originally read `data`
 *   so a delayed cleanup never deletes a concurrently repaired row.
 */
export class PrismaSessionStore extends session.Store {
  private readonly prisma: PrismaClient
  private readonly idleTimeoutMs: number
  private readonly absoluteTimeoutMs: number
  private readonly now: () => number

  constructor(options: PrismaSessionStoreOptions) {
    super()
    this.prisma = options.prisma
    this.idleTimeoutMs = options.idleTimeoutMs
    this.absoluteTimeoutMs = options.absoluteTimeoutMs
    this.now = options.now ?? (() => Date.now())
  }

  override get(
    sid: string,
    callback: (err?: unknown, session?: SessionData | null) => void,
  ): void {
    void this.prisma.session
      .findUnique({ where: { sid } })
      .then(async (row) => {
        if (!row) {
          callback(null, null)
          return
        }

        const nowMs = this.now()
        const sessionData = parseSessionData(row.data)
        if (!sessionData) {
          await this.prisma.session
            .deleteMany({ where: { sid, data: row.data } })
            .catch(() => undefined)
          callback(null, null)
          return
        }

        const absoluteExpired =
          typeof sessionData.absoluteExpiresAtMs === 'number' &&
          sessionData.absoluteExpiresAtMs <= nowMs

        if (absoluteExpired) {
          await this.prisma.session
            .deleteMany({ where: { sid, data: row.data } })
            .catch(() => undefined)
          callback(null, null)
          return
        }

        if (row.expiresAt.getTime() <= nowMs) {
          await this.prisma.session
            .deleteMany({
              where: { sid, expiresAt: { lte: new Date(nowMs) } },
            })
            .catch(() => undefined)
          callback(null, null)
          return
        }

        callback(null, sessionData)
      })
      .catch(() => {
        callback(toSafeError())
      })
  }

  override set(
    sid: string,
    sessionData: SessionData,
    callback?: (err?: unknown) => void,
  ): void {
    void (async () => {
      if (hasPersistenceMetadata(sessionData)) {
        await this.updateExistingSession(sid, sessionData)
        callback?.()
        return
      }

      const nowMs = this.now()
      const { createdAtMs, absoluteExpiresAtMs, expiresAt } =
        computeSessionExpiry({
          sessionData,
          nowMs,
          idleTimeoutMs: this.idleTimeoutMs,
          absoluteTimeoutMs: this.absoluteTimeoutMs,
        })

      const persisted: SessionData = {
        ...sessionData,
        createdAtMs,
        absoluteExpiresAtMs,
      }
      const serialized = JSON.stringify(persisted)
      const userId =
        typeof persisted.userId === 'string' && persisted.userId.length > 0
          ? persisted.userId
          : null

      await this.prisma.session.create({
        data: {
          sid,
          userId,
          data: serialized,
          expiresAt,
        },
      })

      callback?.()
    })().catch(() => {
      callback?.(toSafeError())
    })
  }

  override touch(
    sid: string,
    sessionData: SessionData,
    callback?: (err?: unknown) => void,
  ): void {
    void this.touchExistingSession(sid, sessionData)
      .then(() => {
        callback?.()
      })
      .catch(() => {
        callback?.(toSafeError())
      })
  }

  override destroy(sid: string, callback?: (err?: unknown) => void): void {
    void this.prisma.session
      .deleteMany({ where: { sid } })
      .then(() => {
        callback?.()
      })
      .catch(() => {
        callback?.(toSafeError())
      })
  }

  /**
   * Revokes all active sessions belonging to a specific user (for deactivation,
   * password reset, or role revocation in Phases 4B/4C).
   */
  async revokeUserSessions(userId: string): Promise<number> {
    try {
      const result = await this.prisma.session.deleteMany({
        where: { userId },
      })
      return result.count
    } catch {
      throw toSafeError()
    }
  }

  private async updateExistingSession(
    sid: string,
    sessionData: SessionData,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<LockedSessionRow[]>`
        SELECT \`sid\`, \`data\`, \`expiresAt\`
        FROM \`sessions\`
        WHERE \`sid\` = ${sid}
        FOR UPDATE
      `
      const firstRow = lockedRows[0]
      if (!firstRow) {
        return
      }
      const existing = parseLockedRow(firstRow)

      const clockRows = await tx.$queryRaw<DbClockRow[]>`
        SELECT UTC_TIMESTAMP(3) AS \`dbNow\`
      `
      const dbNowMs = parseDbTimestampMs(clockRows[0]?.dbNow)

      const existingParsed = parseSessionData(existing.data)
      if (!existingParsed) {
        await tx.session.deleteMany({
          where: { sid, data: existing.data },
        })
        return
      }

      if (existing.expiresAt.getTime() <= dbNowMs) {
        await tx.session.deleteMany({
          where: { sid, expiresAt: existing.expiresAt },
        })
        return
      }

      const { createdAtMs, absoluteExpiresAtMs, expiresAt } =
        computeSessionExpiry({
          existingAbsoluteExpiresAtMs: existingParsed.absoluteExpiresAtMs,
          sessionData: existingParsed.createdAtMs
            ? { ...sessionData, createdAtMs: existingParsed.createdAtMs }
            : sessionData,
          nowMs: dbNowMs,
          idleTimeoutMs: this.idleTimeoutMs,
          absoluteTimeoutMs: this.absoluteTimeoutMs,
        })

      if (absoluteExpiresAtMs <= dbNowMs) {
        await tx.session.deleteMany({
          where: { sid, expiresAt: existing.expiresAt },
        })
        return
      }

      const persisted: SessionData = {
        ...sessionData,
        createdAtMs,
        absoluteExpiresAtMs,
      }
      const serialized = JSON.stringify(persisted)
      const userId =
        typeof persisted.userId === 'string' && persisted.userId.length > 0
          ? persisted.userId
          : null

      await tx.session.update({
        where: { sid },
        data: {
          userId,
          data: serialized,
          expiresAt,
        },
      })
    })
  }

  private async touchExistingSession(
    sid: string,
    sessionData: SessionData,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<LockedSessionRow[]>`
        SELECT \`sid\`, \`data\`, \`expiresAt\`
        FROM \`sessions\`
        WHERE \`sid\` = ${sid}
        FOR UPDATE
      `
      const firstRow = lockedRows[0]
      if (!firstRow) {
        return
      }
      const existing = parseLockedRow(firstRow)

      const clockRows = await tx.$queryRaw<DbClockRow[]>`
        SELECT UTC_TIMESTAMP(3) AS \`dbNow\`
      `
      const dbNowMs = parseDbTimestampMs(clockRows[0]?.dbNow)

      const existingParsed = parseSessionData(existing.data)
      if (!existingParsed) {
        await tx.session.deleteMany({
          where: { sid, data: existing.data },
        })
        return
      }

      if (existing.expiresAt.getTime() <= dbNowMs) {
        await tx.session.deleteMany({
          where: { sid, expiresAt: existing.expiresAt },
        })
        return
      }

      const { absoluteExpiresAtMs, expiresAt } = computeSessionExpiry({
        existingAbsoluteExpiresAtMs: existingParsed.absoluteExpiresAtMs,
        sessionData: existingParsed.createdAtMs
          ? { ...sessionData, createdAtMs: existingParsed.createdAtMs }
          : sessionData,
        nowMs: dbNowMs,
        idleTimeoutMs: this.idleTimeoutMs,
        absoluteTimeoutMs: this.absoluteTimeoutMs,
      })

      if (absoluteExpiresAtMs <= dbNowMs) {
        await tx.session.deleteMany({
          where: { sid, expiresAt: existing.expiresAt },
        })
        return
      }

      await tx.session.update({
        where: { sid },
        data: { expiresAt },
      })
    })
  }
}
