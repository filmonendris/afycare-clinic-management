import type { PrismaClient } from '@prisma/client'
import type { RequestHandler } from 'express'
import session from 'express-session'
import type { AppEnv } from '../../config/env.js'
import { PrismaSessionStore } from './prismaSessionStore.js'

export const SESSION_COOKIE_NAME = 'afyacare.sid'

export interface CreateSessionMiddlewareOptions {
  env: Pick<
    AppEnv,
    | 'SESSION_SECRET'
    | 'COOKIE_SECURE'
    | 'SESSION_IDLE_TIMEOUT_MS'
    | 'SESSION_ABSOLUTE_TIMEOUT_MS'
    | 'TRUST_PROXY'
  >
  prisma: PrismaClient
}

/**
 * Builds the configured express-session middleware using the Prisma-backed store.
 * Fails closed if SESSION_SECRET is absent.
 *
 * Designed to be mounted in Phase 4B once authentication endpoints are introduced.
 */
export function createSessionMiddleware({
  env,
  prisma,
}: CreateSessionMiddlewareOptions): {
  middleware: RequestHandler
  store: PrismaSessionStore
} {
  if (!env.SESSION_SECRET) {
    throw new Error(
      'SESSION_SECRET must be configured before initializing session middleware.',
    )
  }

  const store = new PrismaSessionStore({
    prisma,
    idleTimeoutMs: env.SESSION_IDLE_TIMEOUT_MS,
    absoluteTimeoutMs: env.SESSION_ABSOLUTE_TIMEOUT_MS,
  })

  const middleware = session({
    name: SESSION_COOKIE_NAME,
    secret: env.SESSION_SECRET,
    store,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    proxy: env.TRUST_PROXY > 0 ? true : undefined,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.COOKIE_SECURE,
      path: '/',
      maxAge: env.SESSION_IDLE_TIMEOUT_MS,
    },
  })

  return { middleware, store }
}
